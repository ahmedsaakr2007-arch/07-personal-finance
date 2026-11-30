"""Accounts and transactions: rows, transfers, splits, auto rules, reconciliation and CSV import (rules R6-R11, R13, R14, R20)."""

from __future__ import annotations

import csv
import io
from typing import Any

from logic.core import Core, money, parse_day
from logic.exceptions import ValidationError

KINDS = ("checking", "savings", "cash", "credit", "loan", "investment", "asset")
BUDGET_KINDS = ("checking", "savings", "cash", "credit")
FLAGS = ("", "red", "orange", "yellow", "green", "blue", "purple")


class TxnMixin(Core):
    # ---------------------------------------------------------- accounts
    def accounts(self) -> list[dict[str, Any]]:
        out = []
        for a in self.db.rows("SELECT * FROM accounts ORDER BY closed, sort, id"):
            held = money(self.db.value("SELECT SUM(units * price) FROM holdings WHERE account_id = ?", (a["id"],), 0.0) or 0.0) if a["kind"] == "investment" else 0.0
            a["balance"] = money(self.balance(a["id"]) + held)
            a["cleared"] = money(self.balance(a["id"], cleared_only=True) + held)
            a["uncleared"] = money(a["balance"] - a["cleared"])
            a["pending"] = self.db.value("SELECT COUNT(*) FROM transactions WHERE account_id = ? AND approved = 0", (a["id"],), 0)
            out.append(a)
        return out

    def add_account(self, name: str, kind: str, opening: float = 0.0, on_budget: bool | None = None, institution: str = "", color: str = "#545BFE", apr: float = 0.0, min_payment: float = 0.0) -> dict[str, Any]:
        name = (name or "").strip()
        if len(name) < 2:
            raise ValidationError("Give the account a name")
        if kind not in KINDS:
            raise ValidationError("Pick a valid account type")
        if self.db.value("SELECT COUNT(*) FROM accounts WHERE name = ? COLLATE NOCASE", (name,), 0):
            raise ValidationError("An account with this name exists")
        budget = (kind in BUDGET_KINDS) if on_budget is None else bool(on_budget)
        if budget and kind not in BUDGET_KINDS:
            raise ValidationError("Loans, investments and assets are tracking accounts")
        # R1: money in a budget account is income that waits in Ready to Assign, so the opening row is a real income row
        aid = self.db.insert("accounts", {"name": name, "kind": kind, "opening": money(opening) if not budget else 0.0, "on_budget": int(budget), "institution": institution, "color": color, "apr": apr, "min_payment": min_payment,
                                          "sort": int(self.db.value("SELECT MAX(sort) FROM accounts", (), 0)) + 1})
        if kind == "credit" and budget:
            self._card_envelope(name)
        if budget and abs(money(opening)) >= 0.005:
            self.db.insert("transactions", {"account_id": aid, "day": self.today(), "payee_id": self.payee_id("Starting balance"), "category_id": self.rta_category(), "amount": money(opening), "memo": "Opening balance", "cleared": "cleared"})
        self.log("account", name)
        return self.account(aid)

    def _card_envelope(self, name: str) -> None:
        g = self.db.row("SELECT id FROM category_groups WHERE name = 'Credit card payments'")
        gid = int(g["id"]) if g else self.db.insert("category_groups", {"name": "Credit card payments", "color": "#01744E", "sort": 99})
        if not self.db.value("SELECT COUNT(*) FROM categories WHERE name = ?", (f"{name} payment",), 0):
            self.db.insert("categories", {"group_id": gid, "name": f"{name} payment", "emoji": "", "sort": 0})

    def close_account(self, aid: int, closed: bool = True) -> dict[str, Any]:
        a = self.account(aid)
        if closed and abs(self.balance(aid)) > 0.004:            # R13
            raise ValidationError("Move the balance to zero before closing this account")
        self.db.update("accounts", aid, {"closed": int(closed)})
        self.log("account closed" if closed else "account reopened", a["name"])
        return self.account(aid)

    # ------------------------------------------------------ transactions
    def _check_row(self, aid: int, day: str, amount: float, category_id: int | None) -> dict[str, Any]:
        a = self.account(aid)
        if a["closed"]:
            raise ValidationError("This account is closed")           # R13
        parse_day(day)
        if abs(amount) < 0.005:
            raise ValidationError("The amount cannot be zero")        # R20
        if category_id and not a["on_budget"]:
            raise ValidationError("Tracking accounts do not use categories")  # R8
        if category_id:
            self.category(category_id)
        return a

    def _auto_category(self, payee: str) -> tuple[int | None, str]:
        for r in self.db.rows("SELECT * FROM rules WHERE active = 1 ORDER BY id"):
            if r["contains"].lower() in (payee or "").lower():
                self.db.run("UPDATE rules SET hits = hits + 1 WHERE id = ?", (r["id"],))
                return int(r["category_id"]), r["flag"]
        return None, ""

    def add_transaction(self, account_id: int, day: str, payee: str, amount: float, category_id: int | None = None, memo: str = "", cleared: str = "uncleared",
                        flag: str = "", approved: bool = True, recurring_id: int | None = None) -> dict[str, Any]:
        amount = money(amount)
        day = parse_day(day)
        tp = self.db.row("SELECT * FROM payees WHERE name = ? COLLATE NOCASE", ((payee or "").strip(),))
        if tp and tp["transfer_account_id"]:
            return self.add_transfer(account_id, int(tp["transfer_account_id"]), day, abs(amount) if amount < 0 else -abs(amount), memo)["from"]
        if category_id is None and payee:
            category_id, rflag = self._auto_category(payee)           # R14
            flag = flag or rflag
        if category_id is None and tp and tp["default_category_id"] and amount < 0:
            category_id = int(tp["default_category_id"])
        a = self._check_row(account_id, day, amount, category_id)
        if not a["on_budget"]:
            category_id = None
        if flag not in FLAGS:
            raise ValidationError("Unknown flag color")
        tid = self.db.insert("transactions", {"account_id": account_id, "day": day, "payee_id": self.payee_id(payee), "category_id": category_id, "memo": memo, "amount": amount,
                                              "cleared": cleared, "flag": flag, "approved": int(approved), "recurring_id": recurring_id})
        return self.transaction(tid)

    def transaction(self, tid: int) -> dict[str, Any]:
        t = self.db.row("SELECT t.*, p.name AS payee, c.name AS category, a.name AS account FROM transactions t JOIN accounts a ON a.id = t.account_id LEFT JOIN payees p ON p.id = t.payee_id LEFT JOIN categories c ON c.id = t.category_id WHERE t.id = ?", (tid,))
        if not t:
            raise ValidationError("Transaction not found")
        if t["split"]:
            t["lines"] = self.db.rows("SELECT l.*, c.name AS category FROM split_lines l LEFT JOIN categories c ON c.id = l.category_id WHERE l.transaction_id = ? ORDER BY l.id", (tid,))
        return t

    def _locked(self, t: dict[str, Any]) -> None:
        if t["cleared"] == "reconciled":
            raise ValidationError("Reconciled rows are locked")        # R10

    def edit_transaction(self, tid: int, **fields: Any) -> dict[str, Any]:
        t = self.transaction(tid)
        self._locked(t)
        upd: dict[str, Any] = {}
        if "day" in fields:
            upd["day"] = parse_day(fields["day"])
        if "amount" in fields:
            if t["split"] or t["transfer_id"] and self.account(t["account_id"]):
                pass
            upd["amount"] = money(fields["amount"])
            if abs(upd["amount"]) < 0.005:
                raise ValidationError("The amount cannot be zero")
        if "payee" in fields:
            upd["payee_id"] = self.payee_id(fields["payee"])
        if "memo" in fields:
            upd["memo"] = fields["memo"]
        if "flag" in fields:
            if fields["flag"] not in FLAGS:
                raise ValidationError("Unknown flag color")
            upd["flag"] = fields["flag"]
        if "category_id" in fields and not t["split"]:
            cid = fields["category_id"] or None
            if cid and not self.account(t["account_id"])["on_budget"]:
                raise ValidationError("Tracking accounts do not use categories")
            if cid:
                self.category(int(cid))
            upd["category_id"] = cid
        if "approved" in fields:
            upd["approved"] = int(bool(fields["approved"]))
        if "cleared" in fields and fields["cleared"] in ("uncleared", "cleared"):
            upd["cleared"] = fields["cleared"]
        if t["split"] and "amount" in upd:
            total = self.db.value("SELECT SUM(amount) FROM split_lines WHERE transaction_id = ?", (tid,), 0.0)
            if abs(total - upd["amount"]) > 0.004:
                raise ValidationError("Split lines must add up to the amount")     # R9
        self.db.update("transactions", tid, upd)
        if t["transfer_id"]:                                            # R6
            mirror: dict[str, Any] = {k: upd[k] for k in ("day", "memo") if k in upd}
            if "amount" in upd:
                mirror["amount"] = -upd["amount"]
            self.db.update("transactions", t["transfer_id"], mirror)
        return self.transaction(tid)

    def delete_transaction(self, tid: int) -> dict[str, Any]:
        t = self.transaction(tid)
        self._locked(t)
        if t["transfer_id"]:
            other = self.db.row("SELECT cleared FROM transactions WHERE id = ?", (t["transfer_id"],))
            if other and other["cleared"] == "reconciled":
                raise ValidationError("The other side of this transfer is reconciled")
            self.db.run("DELETE FROM transactions WHERE id = ?", (t["transfer_id"],))
        self.db.run("DELETE FROM split_lines WHERE transaction_id = ?", (tid,))
        self.db.run("DELETE FROM transactions WHERE id = ?", (tid,))
        return {"deleted": tid}

    def add_transfer(self, from_id: int, to_id: int, day: str, amount: float, memo: str = "", category_id: int | None = None) -> dict[str, Any]:
        """Money moves from ``from_id`` to ``to_id`` (amount is the outflow of the first account)."""
        if from_id == to_id:
            raise ValidationError("Pick two different accounts")
        a, b = self.account(from_id), self.account(to_id)
        day = parse_day(day)
        amt = abs(money(amount))
        if amt < 0.005:
            raise ValidationError("The amount cannot be zero")
        if a["closed"] or b["closed"]:
            raise ValidationError("This account is closed")
        both_budget = bool(a["on_budget"] and b["on_budget"])
        mixed = bool(a["on_budget"]) != bool(b["on_budget"])
        if both_budget and category_id:
            raise ValidationError("A transfer between budget accounts has no category")      # R7
        if mixed and not category_id:
            raise ValidationError("Choose a category for money that leaves or joins the budget")
        if not mixed and category_id:
            raise ValidationError("This transfer has no category")
        cat_a = category_id if a["on_budget"] and mixed else None
        cat_b = category_id if b["on_budget"] and mixed else None
        pa = self.db.row("SELECT id FROM payees WHERE transfer_account_id = ?", (to_id,))
        pb = self.db.row("SELECT id FROM payees WHERE transfer_account_id = ?", (from_id,))
        pa_id = int(pa["id"]) if pa else self.db.insert("payees", {"name": f"Transfer: {b['name']}", "transfer_account_id": to_id})
        pb_id = int(pb["id"]) if pb else self.db.insert("payees", {"name": f"Transfer: {a['name']}", "transfer_account_id": from_id})
        t1 = self.db.insert("transactions", {"account_id": from_id, "day": day, "payee_id": pa_id, "category_id": cat_a, "memo": memo, "amount": -amt})
        t2 = self.db.insert("transactions", {"account_id": to_id, "day": day, "payee_id": pb_id, "category_id": cat_b, "memo": memo, "amount": amt, "transfer_id": t1})
        self.db.update("transactions", t1, {"transfer_id": t2})
        return {"from": self.transaction(t1), "to": self.transaction(t2)}

    def split_transaction(self, tid: int, lines: list[dict[str, Any]]) -> dict[str, Any]:
        t = self.transaction(tid)
        self._locked(t)
        if t["transfer_id"]:
            raise ValidationError("A transfer cannot be split")
        if len(lines) < 2:
            raise ValidationError("A split needs at least two lines")
        if not self.account(t["account_id"])["on_budget"]:
            raise ValidationError("Tracking accounts do not use categories")
        total = money(sum(float(x["amount"]) for x in lines))
        if abs(total - t["amount"]) > 0.004:
            raise ValidationError("Split lines must add up to the amount")           # R9
        self.db.run("DELETE FROM split_lines WHERE transaction_id = ?", (tid,))
        for x in lines:
            if x.get("category_id"):
                self.category(int(x["category_id"]))
            self.db.insert("split_lines", {"transaction_id": tid, "category_id": x.get("category_id") or None, "amount": money(x["amount"]), "memo": x.get("memo", "")})
        self.db.update("transactions", tid, {"split": 1, "category_id": None})
        return self.transaction(tid)

    def unsplit(self, tid: int, category_id: int | None) -> dict[str, Any]:
        t = self.transaction(tid)
        self._locked(t)
        self.db.run("DELETE FROM split_lines WHERE transaction_id = ?", (tid,))
        self.db.update("transactions", tid, {"split": 0, "category_id": category_id})
        return self.transaction(tid)

    def register(self, account_id: int | None = None, q: str = "", category_id: int | None = None, start: str = "", end: str = "", cleared: str = "", pending: bool = False, limit: int = 400) -> dict[str, Any]:
        where, args = ["1 = 1"], []
        if account_id:
            where.append("t.account_id = ?")
            args.append(account_id)
        if category_id:
            where.append("(t.category_id = ? OR t.id IN (SELECT transaction_id FROM split_lines WHERE category_id = ?))")
            args += [category_id, category_id]
        if q:
            where.append("(p.name LIKE ? OR t.memo LIKE ? OR c.name LIKE ?)")
            args += [f"%{q}%"] * 3
        if start:
            where.append("t.day >= ?")
            args.append(start)
        if end:
            where.append("t.day <= ?")
            args.append(end)
        if cleared:
            where.append("t.cleared = ?")
            args.append(cleared)
        if pending:
            where.append("t.approved = 0")
        rows = self.db.rows(f"SELECT t.*, p.name AS payee, c.name AS category, a.name AS account, a.color AS account_color FROM transactions t JOIN accounts a ON a.id = t.account_id LEFT JOIN payees p ON p.id = t.payee_id LEFT JOIN categories c ON c.id = t.category_id WHERE {' AND '.join(where)} ORDER BY t.day DESC, t.id DESC LIMIT ?", [*args, limit])
        total = self.db.value(f"SELECT COUNT(*) FROM transactions t LEFT JOIN payees p ON p.id = t.payee_id LEFT JOIN categories c ON c.id = t.category_id WHERE {' AND '.join(where)}", args, 0)
        inflow = money(sum(r["amount"] for r in rows if r["amount"] > 0))
        outflow = money(sum(-r["amount"] for r in rows if r["amount"] < 0))
        return {"rows": rows, "count": total, "inflow": inflow, "outflow": outflow}

    def bulk(self, ids: list[int], action: str, value: Any = None) -> dict[str, Any]:
        done = 0
        for tid in ids:
            t = self.transaction(int(tid))
            if t["cleared"] == "reconciled" and action != "flag":
                continue
            if action == "delete":
                self.delete_transaction(int(tid))
            elif action == "category":
                if not t["split"] and not t["transfer_id"] and self.account(t["account_id"])["on_budget"]:
                    self.edit_transaction(int(tid), category_id=value)
            elif action == "approve":
                self.edit_transaction(int(tid), approved=True)
            elif action == "clear":
                self.edit_transaction(int(tid), cleared="cleared")
            elif action == "flag":
                self.db.update("transactions", int(tid), {"flag": value or ""})
            else:
                raise ValidationError("Unknown bulk action")
            done += 1
        return {"done": done}

    # ---------------------------------------------------------- payees, rules
    def payees(self) -> list[dict[str, Any]]:
        return self.db.rows("SELECT p.id, p.name, p.transfer_account_id, COUNT(t.id) AS uses, COALESCE(SUM(t.amount), 0) AS total, MAX(t.day) AS last_day, c.name AS category FROM payees p LEFT JOIN transactions t ON t.payee_id = p.id LEFT JOIN categories c ON c.id = p.default_category_id GROUP BY p.id ORDER BY uses DESC, p.name")

    def rules(self) -> list[dict[str, Any]]:
        return self.db.rows("SELECT r.*, c.name AS category FROM rules r JOIN categories c ON c.id = r.category_id ORDER BY r.id")

    def add_rule(self, contains: str, category_id: int, flag: str = "") -> dict[str, Any]:
        contains = (contains or "").strip()
        if len(contains) < 2:
            raise ValidationError("A rule needs at least 2 letters of the payee name")
        self.category(category_id)
        rid = self.db.insert("rules", {"contains": contains, "category_id": category_id, "flag": flag})
        applied = 0
        for t in self.db.rows("SELECT t.id FROM transactions t JOIN payees p ON p.id = t.payee_id JOIN accounts a ON a.id = t.account_id WHERE t.category_id IS NULL AND t.split = 0 AND t.transfer_id IS NULL AND a.on_budget = 1 AND t.cleared != 'reconciled' AND p.name LIKE ? AND t.amount < 0", (f"%{contains}%",)):
            self.db.update("transactions", t["id"], {"category_id": category_id})
            applied += 1
        return {"id": rid, "applied": applied}

    def toggle_rule(self, rid: int) -> dict[str, Any]:
        r = self.db.row("SELECT * FROM rules WHERE id = ?", (rid,))
        if not r:
            raise ValidationError("Rule not found")
        self.db.update("rules", rid, {"active": 0 if r["active"] else 1})
        return {"active": not r["active"]}

    def delete_rule(self, rid: int) -> dict[str, Any]:
        self.db.run("DELETE FROM rules WHERE id = ?", (rid,))
        return {"deleted": rid}

    # ---------------------------------------------------------- reconcile
    def reconcile(self, account_id: int, statement_balance: float, day: str = "") -> dict[str, Any]:
        a = self.account(account_id)
        cleared = self.balance(account_id, cleared_only=True)
        diff = money(statement_balance - cleared)
        day = parse_day(day or self.today())
        adj = 0.0
        if abs(diff) >= 0.005:                                          # R11
            adj = diff
            self.db.insert("transactions", {"account_id": account_id, "day": day, "payee_id": self.payee_id("Reconciliation Balance Adjustment"),
                                            "category_id": self.rta_category() if a["on_budget"] else None, "amount": diff, "cleared": "cleared", "memo": "Adjustment"})
        self.db.run("UPDATE transactions SET cleared = 'reconciled' WHERE account_id = ? AND cleared = 'cleared'", (account_id,))
        self.db.update("accounts", account_id, {"last_reconciled": day})
        self.db.insert("reconciliations", {"account_id": account_id, "day": day, "statement_balance": money(statement_balance), "adjustment": adj})
        self.log("reconciled", a["name"])
        return {"adjustment": adj, "account": self.account(account_id)}

    def reconcile_info(self, account_id: int) -> dict[str, Any]:
        a = self.account(account_id)
        return {"account": a["name"], "cleared": self.balance(account_id, cleared_only=True), "last": a["last_reconciled"],
                "uncleared_count": self.db.value("SELECT COUNT(*) FROM transactions WHERE account_id = ? AND cleared = 'uncleared'", (account_id,), 0),
                "history": self.db.rows("SELECT * FROM reconciliations WHERE account_id = ? ORDER BY id DESC LIMIT 6", (account_id,))}

    # ------------------------------------------------------------- import
    def import_csv(self, account_id: int, text: str) -> dict[str, Any]:
        """CSV with date, payee, amount (negative = outflow) and an optional memo. Duplicates (same date, payee, amount) are skipped."""
        self.account(account_id)
        reader = csv.DictReader(io.StringIO(text.strip()))
        names = {(n or "").strip().lower(): n for n in (reader.fieldnames or [])}
        if not {"date", "amount"} <= set(names):
            raise ValidationError("The file needs the columns date and amount")
        added = skipped = 0
        for row in reader:
            try:
                day = parse_day(row[names["date"]])
                amount = money(float(row[names["amount"]].replace(",", "")))
            except (ValueError, ValidationError):
                skipped += 1
                continue
            payee = (row.get(names.get("payee", ""), "") or "").strip()
            memo = (row.get(names.get("memo", ""), "") or "").strip()
            dup = self.db.value("SELECT COUNT(*) FROM transactions t LEFT JOIN payees p ON p.id = t.payee_id WHERE t.account_id = ? AND t.day = ? AND t.amount = ? AND COALESCE(p.name, '') = ?", (account_id, day, amount, payee), 0)
            if dup or abs(amount) < 0.005:
                skipped += 1
                continue
            self.add_transaction(account_id, day, payee, amount, memo=memo, approved=False)
            added += 1
        return {"added": added, "skipped": skipped}
