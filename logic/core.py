"""Shared base of the Envelope logic tier: dates, lookups and the envelope budget maths.

Business rules (R1-R20) are enforced in the mixins that import this base:
 R1  Every unit of money sits in exactly one envelope (category); income first lands in "Ready to Assign".
 R2  Ready to Assign = income received up to the month, minus everything assigned up to the month, minus overspending of earlier months.
 R3  Available = last month's available + assigned + activity. Positive money rolls over.
 R4  Overspending a cash envelope turns it red; at month end it resets to 0 and the amount is taken from next month's Ready to Assign.
 R5  Spending on a credit account moves the same amount into that card's payment envelope (only up to what the envelope had).
 R6  A transfer between two accounts writes two linked rows; changing or deleting one changes the other.
 R7  A transfer between a budget account and a tracking account needs a category; between two budget accounts it never has one.
 R8  Tracking (off budget) accounts never use categories and never touch Ready to Assign.
 R9  Split transactions must add up to the transaction amount, with at least two lines.
 R10 Reconciled rows are locked: they cannot be edited or deleted until the account is unlocked by a new reconciliation.
 R11 Reconciling needs the cleared balance to equal the statement balance, or an adjustment row is added.
 R12 Targets: monthly (fill by amount), weekly, by date (amount by a day), spending (refill to amount every month). "Needed this month" comes from the target.
 R13 A closed account must have a zero balance; a closed account takes no new rows.
 R14 Auto rules: the first active rule whose text is inside the payee name sets the category.
 R15 Recurring items enter themselves on the due date when set to auto, otherwise they wait as approvals.
 R16 Loans: payment splits into interest (rate / 12 of the balance) and principal; extra payments shorten the loan.
 R17 Debt payoff plans: snowball pays the smallest balance first, avalanche pays the highest rate first.
 R18 Age of money = days between the spending and the date of the money that paid for it (first in, first out).
 R19 Net worth = assets (budget, tracking, holdings) minus debts, snapshotted every month.
 R20 Amounts are rounded to cents and a row needs a real date, an account and a non-zero amount.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

from data.database import Database
from logic.exceptions import ValidationError

RTA_NAME = "Ready to Assign"
FMT = "%Y-%m-%d"


def money(x: float) -> float:
    return round(float(x) + 0.0, 2)


def month_of(day: str) -> str:
    return day[:7]


def add_months(month: str, n: int) -> str:
    y, m = int(month[:4]), int(month[5:7])
    t = y * 12 + (m - 1) + n
    return f"{t // 12:04d}-{t % 12 + 1:02d}"


def month_end(month: str) -> str:
    nxt = add_months(month, 1)
    return (datetime.strptime(nxt + "-01", FMT) - timedelta(days=1)).strftime(FMT)


def parse_day(day: Any) -> str:
    try:
        return datetime.strptime(str(day)[:10], FMT).strftime(FMT)
    except ValueError:
        raise ValidationError("Enter a real date as YYYY-MM-DD") from None


def months_between(a: str, b: str) -> list[str]:
    out, cur = [], a
    while cur <= b:
        out.append(cur)
        cur = add_months(cur, 1)
    return out


class Core:
    db: Database

    def __init__(self, db: Database):
        self.db = db

    # ----------------------------------------------------------- clock
    def today(self) -> str:
        return date.today().strftime(FMT)

    def this_month(self) -> str:
        return self.today()[:7]

    def setting(self, key: str, default: str = "") -> str:
        r = self.db.row("SELECT value FROM settings WHERE key = ?", (key,))
        return r["value"] if r else default

    def log(self, action: str, detail: str = "") -> None:
        self.db.insert("activity_log", {"at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "action": action, "detail": detail})

    # --------------------------------------------------------- lookups
    def account(self, aid: int) -> dict[str, Any]:
        a = self.db.row("SELECT * FROM accounts WHERE id = ?", (aid,))
        if not a:
            raise ValidationError("Account not found")
        return a

    def category(self, cid: int) -> dict[str, Any]:
        c = self.db.row("SELECT c.*, g.name AS group_name FROM categories c JOIN category_groups g ON g.id = c.group_id WHERE c.id = ?", (cid,))
        if not c:
            raise ValidationError("Category not found")
        return c

    def rta_category(self) -> int:
        return int(self.db.value("SELECT id FROM categories WHERE name = ?", (RTA_NAME,), 0))

    def first_month(self) -> str:
        d = self.db.value("SELECT MIN(day) FROM transactions", (), "")
        return (d or self.today())[:7]

    def payee_id(self, name: str) -> int | None:
        name = (name or "").strip()
        if not name:
            return None
        r = self.db.row("SELECT id FROM payees WHERE name = ? COLLATE NOCASE", (name,))
        if r:
            return int(r["id"])
        return self.db.insert("payees", {"name": name})

    # -------------------------------------------------------- balances
    def balance(self, aid: int, cleared_only: bool = False, upto: str | None = None) -> float:
        a = self.account(aid)
        sql = "SELECT SUM(amount) FROM transactions WHERE account_id = ?"
        args: list[Any] = [aid]
        if cleared_only:
            sql += " AND cleared != 'uncleared'"
        if upto:
            sql += " AND day <= ?"
            args.append(upto)
        return money(a["opening"] + self.db.value(sql, args, 0.0))

    # ------------------------------------------------------ envelopes
    def _activity(self, month: str) -> dict[int, float]:
        """Per category: money in or out during the month (plain rows plus split lines)."""
        out: dict[int, float] = {}
        for r in self.db.rows("SELECT category_id AS c, SUM(amount) AS s FROM transactions WHERE substr(day, 1, 7) = ? AND category_id IS NOT NULL AND split = 0 GROUP BY category_id", (month,)):
            out[r["c"]] = out.get(r["c"], 0.0) + r["s"]
        for r in self.db.rows("SELECT l.category_id AS c, SUM(l.amount) AS s FROM split_lines l JOIN transactions t ON t.id = l.transaction_id WHERE substr(t.day, 1, 7) = ? AND l.category_id IS NOT NULL GROUP BY l.category_id", (month,)):
            out[r["c"]] = out.get(r["c"], 0.0) + r["s"]
        return out

    def _card_moves(self, month: str, avail_before: dict[int, float], assigned: dict[int, float], act: dict[int, float]) -> dict[int, float]:
        """R5: credit card spending moves into the card's payment envelope, up to what the spent envelope held."""
        moves: dict[int, float] = {}
        cards = {r["id"]: r for r in self.db.rows("SELECT id, name FROM accounts WHERE kind = 'credit' AND on_budget = 1")}
        if not cards:
            return moves
        pay_cat = {r["name"].replace(" payment", ""): r["id"] for r in self.db.rows("SELECT c.id, c.name FROM categories c JOIN category_groups g ON g.id = c.group_id WHERE g.name = 'Credit card payments'")}
        spend: dict[tuple[int, int], float] = {}
        for r in self.db.rows("SELECT account_id AS a, category_id AS c, SUM(amount) AS s FROM transactions WHERE substr(day, 1, 7) = ? AND amount < 0 AND category_id IS NOT NULL AND split = 0 AND account_id IN (%s) GROUP BY account_id, category_id" % ",".join(str(i) for i in cards), (month,)):
            spend[(r["a"], r["c"])] = -r["s"]
        for (aid, cid), amt in spend.items():
            pc = pay_cat.get(cards[aid]["name"])
            if not pc or cid == pc:
                continue
            funded = max(0.0, min(amt, avail_before.get(cid, 0.0) + assigned.get(cid, 0.0)))
            moves[pc] = moves.get(pc, 0.0) + funded
        return moves

    def envelopes(self, upto: str) -> dict[str, Any]:
        """Run the budget from the first month to ``upto``. Returns the table for ``upto`` and Ready to Assign."""
        rta_id = self.rta_category()
        start = min(self.first_month(), upto)
        avail: dict[int, float] = {}
        carry = {r["id"]: int(r["carry_over"]) for r in self.db.rows("SELECT id, carry_over FROM categories")}
        released_total = 0.0
        overspent_total = 0.0
        income_total = 0.0
        assigned_total = 0.0
        table: dict[int, dict[str, float]] = {}
        for m in months_between(start, upto):
            assigned = {r["category_id"]: r["assigned"] for r in self.db.rows("SELECT category_id, assigned FROM budget_months WHERE month = ?", (m,))}
            act = self._activity(m)
            income = act.pop(rta_id, 0.0)
            income_total += income
            moves = self._card_moves(m, avail, assigned, act)
            row: dict[int, dict[str, float]] = {}
            cat_ids = [r["id"] for r in self.db.rows("SELECT id FROM categories WHERE id != ?", (rta_id,))]
            assigned_total += sum(assigned.get(c, 0.0) for c in cat_ids)
            for c in cat_ids:
                before = avail.get(c, 0.0)
                a = assigned.get(c, 0.0)
                ac = act.get(c, 0.0) + moves.get(c, 0.0)
                av = money(before + a + ac)
                row[c] = {"assigned": a, "activity": money(ac), "available": av, "before": before}
            if m < upto:
                for c, v in row.items():
                    if v["available"] < 0:
                        overspent_total += -v["available"]
                        avail[c] = 0.0
                    elif carry.get(c, 1):
                        avail[c] = v["available"]
                    else:
                        released_total += v["available"]
                        avail[c] = 0.0
            else:
                table = row
        rta = money(income_total - assigned_total - overspent_total + released_total)
        return {"rows": table, "rta": rta, "income": money(income_total), "assigned_total": money(assigned_total), "overspent_prior": money(overspent_total),
                "released": money(released_total)}
