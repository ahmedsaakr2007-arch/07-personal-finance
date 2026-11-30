"""Planning and insight: recurring items, loans, debt payoff, investments, net worth, age of money, reports (rules R15-R19)."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from logic.budget import BudgetMixin
from logic.core import FMT, add_months, money, month_end, months_between, parse_day
from logic.exceptions import ValidationError

FREQ = ("weekly", "biweekly", "monthly", "yearly")


def next_due(day: str, freq: str) -> str:
    d = datetime.strptime(day, FMT)
    if freq == "weekly":
        return (d + timedelta(days=7)).strftime(FMT)
    if freq == "biweekly":
        return (d + timedelta(days=14)).strftime(FMT)
    n = 1 if freq == "monthly" else 12
    m = add_months(day[:7], n)
    last = int(month_end(m)[8:])
    return f"{m}-{min(int(day[8:]), last):02d}"


def amortize(balance: float, rate: float, payment: float, extra: float = 0.0, limit: int = 600) -> dict[str, Any]:
    """R16: monthly interest = balance * rate / 12; the rest of the payment is principal."""
    rows, interest_total, months = [], 0.0, 0
    bal = balance
    while bal > 0.005 and months < limit:
        interest = bal * rate / 1200.0
        pay = min(bal + interest, payment + extra)
        if pay <= interest + 1e-9:
            break
        principal = pay - interest
        bal -= principal
        interest_total += interest
        months += 1
        rows.append({"n": months, "interest": money(interest), "principal": money(principal), "balance": money(max(bal, 0.0))})
    return {"months": months, "interest": money(interest_total), "rows": rows}


class PlanMixin(BudgetMixin):
    # ----------------------------------------------------------- recurring
    def recurring_list(self) -> list[dict[str, Any]]:
        out = self.db.rows("SELECT r.*, p.name AS payee, c.name AS category, a.name AS account FROM recurring r JOIN accounts a ON a.id = r.account_id LEFT JOIN payees p ON p.id = r.payee_id LEFT JOIN categories c ON c.id = r.category_id ORDER BY r.active DESC, r.next_date")
        today = self.today()
        for r in out:
            r["days"] = (datetime.strptime(r["next_date"], FMT) - datetime.strptime(today, FMT)).days
            r["state"] = "overdue" if r["days"] < 0 else "soon" if r["days"] <= 7 else "later"
        return out

    def add_recurring(self, account_id: int, payee: str, amount: float, frequency: str, next_date: str, category_id: int | None = None, memo: str = "", auto: bool = False) -> dict[str, Any]:
        if frequency not in FREQ:
            raise ValidationError("Pick weekly, every two weeks, monthly or yearly")
        self._check_row(account_id, next_date, money(amount), category_id)
        rid = self.db.insert("recurring", {"account_id": account_id, "payee_id": self.payee_id(payee), "category_id": category_id, "amount": money(amount), "frequency": frequency,
                                           "next_date": parse_day(next_date), "memo": memo, "auto": int(auto)})
        return {"id": rid}

    def post_recurring(self, rid: int, approved: bool = True) -> dict[str, Any]:
        r = self.db.row("SELECT r.*, p.name AS payee FROM recurring r LEFT JOIN payees p ON p.id = r.payee_id WHERE r.id = ?", (rid,))
        if not r or not r["active"]:
            raise ValidationError("This recurring item is not active")
        t = self.add_transaction(r["account_id"], r["next_date"], r["payee"] or "", r["amount"], r["category_id"], r["memo"], approved=approved, recurring_id=rid)
        self.db.update("recurring", rid, {"next_date": next_due(r["next_date"], r["frequency"])})
        return t

    def toggle_recurring(self, rid: int) -> dict[str, Any]:
        r = self.db.row("SELECT * FROM recurring WHERE id = ?", (rid,))
        if not r:
            raise ValidationError("Not found")
        self.db.update("recurring", rid, {"active": 0 if r["active"] else 1})
        return {"active": not r["active"]}

    def roll_forward(self) -> dict[str, Any]:
        """R15: enter every auto item that is due, and keep this month's net worth snapshot fresh."""
        today, n = self.today(), 0
        for r in self.db.rows("SELECT id FROM recurring WHERE active = 1 AND auto = 1 AND next_date <= ?", (today,)):
            for _ in range(40):
                cur = self.db.row("SELECT next_date FROM recurring WHERE id = ?", (r["id"],))
                if not cur or cur["next_date"] > today:
                    break
                self.post_recurring(r["id"], approved=False)
                n += 1
        self.snapshot()
        return {"entered": n}

    # ---------------------------------------------------------------- loans
    def loans(self) -> list[dict[str, Any]]:
        out = []
        for ln in self.db.rows("SELECT l.*, a.name, a.color FROM loans l JOIN accounts a ON a.id = l.account_id ORDER BY l.id"):
            bal = -self.balance(ln["account_id"])
            base = amortize(bal, ln["rate"], ln["payment"])
            fast = amortize(bal, ln["rate"], ln["payment"], ln["extra"])
            paid = max(0.0, ln["original"] - bal)
            out.append({**ln, "balance": money(bal), "paid": money(paid), "pct": int(min(100, paid / ln["original"] * 100)) if ln["original"] else 0,
                        "months_left": base["months"], "interest_left": base["interest"], "months_with_extra": fast["months"], "interest_with_extra": fast["interest"],
                        "interest_saved": money(base["interest"] - fast["interest"]), "payoff": add_months(self.this_month(), base["months"])})
        return out

    def loan_schedule(self, loan_id: int, extra: float | None = None) -> dict[str, Any]:
        ln = self.db.row("SELECT * FROM loans WHERE id = ?", (loan_id,))
        if not ln:
            raise ValidationError("Loan not found")
        ex = ln["extra"] if extra is None else max(0.0, float(extra))
        bal = -self.balance(ln["account_id"])
        return {"loan": ln, "balance": money(bal), "plain": amortize(bal, ln["rate"], ln["payment"]), "fast": amortize(bal, ln["rate"], ln["payment"], ex), "extra": ex}

    def set_loan_extra(self, loan_id: int, extra: float) -> dict[str, Any]:
        if extra < 0:
            raise ValidationError("Extra payment cannot be negative")
        self.db.update("loans", loan_id, {"extra": money(extra)})
        return self.loan_schedule(loan_id)

    # ----------------------------------------------------------- debt plan
    def debt_plan(self, method: str = "snowball", extra: float = 0.0) -> dict[str, Any]:
        """R17: snowball pays the smallest balance first, avalanche the highest rate first."""
        if method not in ("snowball", "avalanche"):
            raise ValidationError("Pick snowball or avalanche")
        debts = []
        for a in self.db.rows("SELECT * FROM accounts WHERE kind IN ('credit','loan') AND closed = 0"):
            bal = -self.balance(a["id"])
            if bal <= 0.005:
                continue
            ln = self.db.row("SELECT * FROM loans WHERE account_id = ?", (a["id"],))
            rate = ln["rate"] if ln else a["apr"]
            mn = ln["payment"] if ln else (a["min_payment"] or max(25.0, bal * 0.03))
            debts.append({"id": a["id"], "name": a["name"], "balance": bal, "rate": rate, "min": mn})
        if not debts:
            return {"method": method, "extra": extra, "months": 0, "interest": 0.0, "order": [], "timeline": []}
        order = sorted(debts, key=(lambda d: d["balance"]) if method == "snowball" else (lambda d: -d["rate"]))
        sim = [dict(d) for d in order]
        months, interest, timeline, done_at = 0, 0.0, [], {}
        while any(d["balance"] > 0.005 for d in sim) and months < 600:
            months += 1
            pool = extra + sum(d["min"] for d in sim if d["balance"] > 0.005)
            for d in sim:
                if d["balance"] > 0.005:
                    i = d["balance"] * d["rate"] / 1200
                    d["balance"] += i
                    interest += i
            for d in sim:
                if d["balance"] > 0.005:
                    p = min(d["balance"], d["min"])
                    d["balance"] -= p
                    pool -= p
            for d in sim:
                if d["balance"] > 0.005 and pool > 0:
                    p = min(d["balance"], pool)
                    d["balance"] -= p
                    pool -= p
                    break
            for d in sim:
                if d["balance"] <= 0.005 and d["id"] not in done_at:
                    done_at[d["id"]] = months
            timeline.append({"month": months, "total": money(sum(max(0.0, d["balance"]) for d in sim))})
        return {"method": method, "extra": extra, "months": months, "interest": money(interest), "debt_free": add_months(self.this_month(), months),
                "order": [{**d, "balance": money(d["balance"]), "paid_off_in": done_at.get(d["id"], months)} for d in order], "timeline": timeline[:: max(1, len(timeline) // 36)]}

    # ----------------------------------------------------------- investing
    def portfolio(self) -> dict[str, Any]:
        rows = self.db.rows("SELECT h.*, a.name AS account FROM holdings h JOIN accounts a ON a.id = h.account_id ORDER BY h.units * h.price DESC")
        classes: dict[str, float] = {}
        value = cost = 0.0
        for h in rows:
            h["value"] = money(h["units"] * h["price"])
            h["gain"] = money(h["value"] - h["cost"])
            h["gain_pct"] = round(h["gain"] / h["cost"] * 100, 1) if h["cost"] else 0.0
            h["history"] = [r["price"] for r in self.db.rows("SELECT price FROM price_history WHERE symbol = ? ORDER BY day", (h["symbol"],))]
            classes[h["class"]] = classes.get(h["class"], 0.0) + h["value"]
            value += h["value"]
            cost += h["cost"]
        return {"holdings": rows, "value": money(value), "cost": money(cost), "gain": money(value - cost), "classes": [{"name": k, "value": money(v)} for k, v in sorted(classes.items(), key=lambda x: -x[1])]}

    def update_price(self, symbol: str, price: float) -> dict[str, Any]:
        if price <= 0:
            raise ValidationError("A price must be above zero")
        if not self.db.value("SELECT COUNT(*) FROM holdings WHERE symbol = ?", (symbol,), 0):
            raise ValidationError("Unknown symbol")
        self.db.run("UPDATE holdings SET price = ? WHERE symbol = ?", (money(price), symbol))
        self.db.run("INSERT OR REPLACE INTO price_history (symbol, day, price) VALUES (?, ?, ?)", (symbol, self.today(), money(price)))
        self.snapshot()
        return self.portfolio()

    # ------------------------------------------------------------ net worth
    def worth_now(self) -> dict[str, float]:
        assets = debts = 0.0
        for a in self.db.rows("SELECT id, kind FROM accounts WHERE closed = 0"):
            if a["kind"] == "investment":
                bal = self.db.value("SELECT SUM(units * price) FROM holdings WHERE account_id = ?", (a["id"],), 0.0) + self.balance(a["id"])
            else:
                bal = self.balance(a["id"])
            if bal >= 0:
                assets += bal
            else:
                debts += -bal
        return {"assets": money(assets), "debts": money(debts), "net": money(assets - debts)}

    def snapshot(self) -> None:
        w = self.worth_now()
        self.db.run("INSERT OR REPLACE INTO net_worth_snapshots (day, assets, debts) VALUES (?, ?, ?)", (self.today(), w["assets"], w["debts"]))

    def net_worth(self) -> dict[str, Any]:
        snaps = self.db.rows("SELECT * FROM net_worth_snapshots ORDER BY day")
        by_kind: dict[str, float] = {}
        for a in self.accounts():
            if a["closed"]:
                continue
            bal = a["balance"] + (self.db.value("SELECT SUM(units * price) FROM holdings WHERE account_id = ?", (a["id"],), 0.0) if a["kind"] == "investment" else 0.0)
            by_kind[a["kind"]] = by_kind.get(a["kind"], 0.0) + bal
        return {"now": self.worth_now(), "series": [{"day": s["day"], "assets": s["assets"], "debts": s["debts"], "net": money(s["assets"] - s["debts"])} for s in snaps],
                "by_kind": [{"kind": k, "value": money(v)} for k, v in sorted(by_kind.items(), key=lambda x: -abs(x[1]))]}

    # --------------------------------------------------------- age of money
    def age_of_money(self) -> dict[str, Any]:
        """R18: spend is matched to income first in, first out; the age is the average gap of the last 10 spends."""
        rta = self.rta_category()
        lots = [[r["day"], r["amount"]] for r in self.db.rows("SELECT day, amount FROM transactions WHERE category_id = ? AND amount > 0 ORDER BY day, id", (rta,))]
        spends = self.db.rows("SELECT t.day, -t.amount AS amount FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.amount < 0 AND t.category_id IS NOT NULL AND t.transfer_id IS NULL AND a.on_budget = 1 AND t.category_id != ? ORDER BY t.day, t.id", (rta,))
        ages: list[tuple[str, int]] = []
        i = 0
        for s in spends:
            need = s["amount"]
            weighted = 0.0
            got = 0.0
            while need > 0.005 and i < len(lots):
                take = min(need, lots[i][1])
                gap = (datetime.strptime(s["day"], FMT) - datetime.strptime(lots[i][0], FMT)).days
                weighted += take * max(gap, 0)
                got += take
                lots[i][1] -= take
                need -= take
                if lots[i][1] <= 0.005:
                    i += 1
            if got > 0:
                ages.append((s["day"], int(weighted / got)))
        last = [a for _, a in ages[-10:]]
        return {"days": int(sum(last) / len(last)) if last else 0, "history": [{"day": d, "age": a} for d, a in ages[-60:]]}

    # ------------------------------------------------------------- reports
    def spending_report(self, start: str, end: str) -> dict[str, Any]:
        rta = self.rta_category()
        rows = self.db.rows("""SELECT c.id, c.name, g.name AS grp, g.color, -SUM(x.amount) AS spent, COUNT(*) AS n FROM (
              SELECT category_id, amount FROM transactions WHERE day BETWEEN ? AND ? AND split = 0 AND transfer_id IS NULL AND category_id IS NOT NULL
              UNION ALL SELECT l.category_id, l.amount FROM split_lines l JOIN transactions t ON t.id = l.transaction_id WHERE t.day BETWEEN ? AND ?) x
              JOIN categories c ON c.id = x.category_id JOIN category_groups g ON g.id = c.group_id WHERE c.id != ? GROUP BY c.id HAVING spent > 0 ORDER BY spent DESC""", (start, end, start, end, rta))
        total = money(sum(r["spent"] for r in rows))
        groups: dict[str, dict[str, Any]] = {}
        for r in rows:
            g = groups.setdefault(r["grp"], {"name": r["grp"], "color": r["color"], "spent": 0.0})
            g["spent"] = money(g["spent"] + r["spent"])
        payees = self.db.rows("SELECT p.name, -SUM(t.amount) AS spent, COUNT(*) AS n FROM transactions t JOIN payees p ON p.id = t.payee_id WHERE t.day BETWEEN ? AND ? AND t.amount < 0 AND t.transfer_id IS NULL AND t.category_id IS NOT NULL AND t.category_id != ? GROUP BY p.id ORDER BY spent DESC LIMIT 10", (start, end, rta))
        return {"total": total, "categories": [{**r, "spent": money(r["spent"]), "pct": round(r["spent"] / total * 100, 1) if total else 0} for r in rows], "groups": sorted(groups.values(), key=lambda g: -g["spent"]), "payees": payees}

    def income_expense(self, months: int = 12) -> dict[str, Any]:
        end = self.this_month()
        out = []
        rta = self.rta_category()
        for m in months_between(add_months(end, -(months - 1)), end):
            inc = self.db.value("SELECT SUM(amount) FROM transactions WHERE category_id = ? AND amount > 0 AND substr(day, 1, 7) = ?", (rta, m), 0.0)
            exp = self.db.value("SELECT -SUM(t.amount) FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE a.on_budget = 1 AND t.amount < 0 AND t.transfer_id IS NULL AND (t.category_id != ? OR t.category_id IS NULL) AND substr(t.day, 1, 7) = ?", (rta, m), 0.0)
            out.append({"month": m, "income": money(inc), "expense": money(exp), "net": money(inc - exp)})
        saved = sum(x["net"] for x in out)
        total_in = sum(x["income"] for x in out)
        return {"months": out, "saving_rate": round(saved / total_in * 100, 1) if total_in else 0.0, "income": money(total_in), "expense": money(sum(x["expense"] for x in out))}

    def trends(self, months: int = 6) -> dict[str, Any]:
        end = self.this_month()
        ms = months_between(add_months(end, -(months - 1)), end)
        series = []
        for g in self.db.rows("SELECT id, name, color FROM category_groups WHERE name NOT IN ('Inflow', 'Credit card payments') ORDER BY sort"):
            vals = []
            for m in ms:
                s = self.db.value("SELECT -SUM(t.amount) FROM transactions t JOIN categories c ON c.id = t.category_id WHERE c.group_id = ? AND t.amount < 0 AND t.transfer_id IS NULL AND substr(t.day, 1, 7) = ?", (g["id"], m), 0.0)
                vals.append(money(s))
            series.append({"name": g["name"], "color": g["color"], "values": vals})
        return {"months": ms, "series": series}

    # -------------------------------------------------------------- search
    def search(self, q: str) -> list[dict[str, Any]]:
        q = (q or "").strip()
        if len(q) < 2:
            return []
        out: list[dict[str, Any]] = []
        for a in self.db.rows("SELECT id, name, kind FROM accounts WHERE name LIKE ? LIMIT 4", (f"%{q}%",)):
            out.append({"kind": "account", "id": a["id"], "label": a["name"], "sub": a["kind"]})
        for c in self.db.rows("SELECT id, name FROM categories WHERE name LIKE ? LIMIT 5", (f"%{q}%",)):
            out.append({"kind": "category", "id": c["id"], "label": c["name"], "sub": "Envelope"})
        for p in self.db.rows("SELECT id, name FROM payees WHERE name LIKE ? AND transfer_account_id IS NULL LIMIT 5", (f"%{q}%",)):
            out.append({"kind": "payee", "id": p["id"], "label": p["name"], "sub": "Payee"})
        return out

    # ----------------------------------------------------------- overview
    def overview(self) -> dict[str, Any]:
        month = self.this_month()
        view = self.month_view(month)
        prev = self.month_view(add_months(month, -1))
        worth = self.net_worth()
        ie = self.income_expense(6)
        rec = [r for r in self.recurring_list() if r["active"]][:6]
        spend_now = self.spending_report(month + "-01", month_end(month))
        spend_prev = self.spending_report(add_months(month, -1) + "-01", month_end(add_months(month, -1)))
        goals = []
        for g in view["groups"]:
            for c in g["categories"]:
                if c["target"]["kind"] != "none" and not c["hidden"]:
                    goals.append({"id": c["id"], "name": c["name"], "emoji": c["emoji"], "pct": c["target"]["pct"], "needed": c["target"]["needed"], "label": c["target"]["label"], "available": c["available"], "color": g["color"]})
        return {"month": month, "rta": view["rta"], "underfunded": view["underfunded"], "overspent": view["overspent"], "net_worth": worth["now"], "worth_series": worth["series"][-12:],
                "accounts": [a for a in self.accounts() if not a["closed"]], "pending": self.db.value("SELECT COUNT(*) FROM transactions WHERE approved = 0", (), 0), "uncategorized": self.db.value("SELECT COUNT(*) FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.category_id IS NULL AND t.split = 0 AND t.transfer_id IS NULL AND a.on_budget = 1", (), 0),
                "income_expense": ie["months"], "saving_rate": ie["saving_rate"], "upcoming": rec, "spent": spend_now["total"], "spent_prev": spend_prev["total"], "top_spend": spend_now["categories"][:6],
                "age": self.age_of_money()["days"], "goals": sorted(goals, key=lambda g: g["pct"])[:6], "groups": spend_now["groups"]}
