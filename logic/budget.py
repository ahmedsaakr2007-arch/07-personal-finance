"""The envelope budget: month view, assigning, moving money, targets and auto-assign (rules R1-R5, R12)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from logic.core import RTA_NAME, add_months, money, month_end, months_between
from logic.exceptions import ValidationError
from logic.txns import TxnMixin

TARGETS = ("none", "monthly", "weekly", "by_date", "spending")


def mondays(month: str) -> int:
    first = datetime.strptime(month + "-01", "%Y-%m-%d").toordinal()
    last = datetime.strptime(month_end(month), "%Y-%m-%d").toordinal()
    return sum(1 for o in range(first, last + 1) if datetime.fromordinal(o).weekday() == 0)


class BudgetMixin(TxnMixin):
    # ------------------------------------------------------------ targets
    def target_progress(self, c: dict[str, Any], month: str, row: dict[str, float]) -> dict[str, Any]:
        kind, amt = c["target_kind"], float(c["target_amount"])
        out: dict[str, Any] = {"kind": kind, "amount": amt, "needed": 0.0, "pct": 0, "state": "none", "label": ""}
        if kind == "none" or amt <= 0:
            return out
        before, assigned, avail = row["before"], row["assigned"], row["available"]
        if kind == "monthly":
            total_goal = amt
            needed = max(0.0, amt - before - assigned)
            out["label"] = "Fill up to " + f"{amt:.2f}" + " each month"
        elif kind == "spending":
            total_goal = amt
            needed = max(0.0, amt - assigned)
            out["label"] = "Set aside " + f"{amt:.2f}" + " every month"
        elif kind == "weekly":
            total_goal = amt * mondays(month)
            needed = max(0.0, total_goal - before - assigned)
            out["label"] = f"{amt:.2f} every week"
        else:  # by_date
            end = (c["target_date"] or month_end(month))[:7]
            left = max(1, len(months_between(month, end)))
            total_goal = amt
            per = max(0.0, (amt - before) / left)
            needed = max(0.0, per - assigned) if before + assigned < amt else 0.0
            out["label"] = f"{amt:.2f} by {c['target_date'] or month_end(month)}"
        out["needed"] = money(needed)
        funded = (before + assigned) if kind != "spending" else assigned
        out["pct"] = int(max(0, min(100, funded / total_goal * 100))) if total_goal else 0
        out["state"] = "funded" if needed < 0.005 else "underfunded"
        if kind == "by_date":
            out["pct"] = int(max(0, min(100, (before + assigned) / amt * 100)))
        _ = avail
        return out

    # ------------------------------------------------------------- views
    def month_view(self, month: str = "") -> dict[str, Any]:
        month = month or self.this_month()
        env = self.envelopes(month)
        rows, rta = env["rows"], env["rta"]
        groups = []
        tot = {"assigned": 0.0, "activity": 0.0, "available": 0.0}
        under_total = 0.0
        overspent = 0
        for g in self.db.rows("SELECT * FROM category_groups WHERE name != 'Inflow' ORDER BY sort, id"):
            cats = []
            for c in self.db.rows("SELECT * FROM categories WHERE group_id = ? ORDER BY sort, id", (g["id"],)):
                r = rows.get(c["id"], {"assigned": 0.0, "activity": 0.0, "available": 0.0, "before": 0.0})
                tp = self.target_progress(c, month, r)
                state = "over" if r["available"] < -0.004 else ("zero" if abs(r["available"]) < 0.005 else "ok")
                if state == "over":
                    overspent += 1
                if tp["state"] == "underfunded":
                    under_total += tp["needed"]
                cats.append({**c, **r, "target": tp, "state": state})
                if not c["hidden"]:
                    for k in tot:
                        tot[k] += r[k]
            groups.append({**g, "categories": cats, "assigned": money(sum(x["assigned"] for x in cats)), "activity": money(sum(x["activity"] for x in cats)), "available": money(sum(x["available"] for x in cats))})
        return {"month": month, "rta": rta, "groups": groups, "totals": {k: money(v) for k, v in tot.items()}, "underfunded": money(under_total), "overspent": overspent,
                "income": env["income"], "overspent_prior": env["overspent_prior"], "note": (self.db.row("SELECT text FROM notes WHERE month = ? ORDER BY id DESC", (month,)) or {}).get("text", "")}

    def category_detail(self, cid: int, month: str) -> dict[str, Any]:
        c = self.category(cid)
        view = self.month_view(month)
        row = next((x for g in view["groups"] for x in g["categories"] if x["id"] == cid), None)
        recent = self.register(category_id=cid, start=month + "-01", end=month_end(month), limit=12)["rows"]
        history = []
        for m in months_between(add_months(month, -5), month):
            e = self.envelopes(m)["rows"].get(cid)
            history.append({"month": m, "assigned": e["assigned"] if e else 0.0, "activity": e["activity"] if e else 0.0})
        return {"category": c, "row": row, "recent": recent, "history": history}

    # ---------------------------------------------------------- assigning
    def assign(self, month: str, category_id: int, amount: float) -> dict[str, Any]:
        c = self.category(category_id)
        if c["name"] == RTA_NAME:
            raise ValidationError("Money is assigned to envelopes, not to Ready to Assign")
        amt = money(amount)
        self.db.run("INSERT INTO budget_months (month, category_id, assigned) VALUES (?, ?, ?) ON CONFLICT (month, category_id) DO UPDATE SET assigned = excluded.assigned", (month, category_id, amt))
        return self.month_view(month)

    def move_money(self, month: str, from_id: int, to_id: int, amount: float) -> dict[str, Any]:
        amt = money(amount)
        if amt <= 0:
            raise ValidationError("Move a positive amount")
        if from_id == to_id:
            raise ValidationError("Pick two different envelopes")
        view = self.month_view(month)
        avail = {x["id"]: x for g in view["groups"] for x in g["categories"]}
        if from_id not in avail or to_id not in avail:
            raise ValidationError("Envelope not found")
        if avail[from_id]["available"] < amt - 0.004:
            raise ValidationError("That envelope does not have this much available")
        self.assign(month, from_id, avail[from_id]["assigned"] - amt)
        self.assign(month, to_id, avail[to_id]["assigned"] + amt)
        self.log("moved money", f"{amt:.2f}")
        return self.month_view(month)

    # ------------------------------------------------- carry-over and rollover
    def set_carry(self, category_id: int, on: bool) -> dict[str, Any]:
        """Turn the per-envelope carry-over switch on or off."""
        self.category(category_id)
        self.db.update("categories", category_id, {"carry_over": 1 if on else 0})
        self.log("carry-over", ("on " if on else "off ") + str(category_id))
        return {"ok": True, "carry_over": 1 if on else 0}

    def rollover_month(self, month: str = "") -> dict[str, Any]:
        """Close the month for every envelope whose switch is off: its leftover goes back to Ready to Assign."""
        month = month or self.this_month()
        view = self.month_view(month)
        moved = 0.0
        names: list[str] = []
        for g in view["groups"]:
            for c in g["categories"]:
                if c["hidden"] or int(c.get("carry_over", 1)):
                    continue
                if c["available"] > 0.004:
                    self.assign(month, c["id"], c["assigned"] - c["available"])
                    moved += c["available"]
                    names.append(c["name"])
        if names:
            self.log("rollover", month + " " + f"{moved:.2f}")
        out = self.month_view(month)
        out["moved"] = money(moved)
        out["released_from"] = names
        return out

    def month_summary(self, month: str = "") -> dict[str, Any]:
        """What came in, what went out, what is left, and the three envelopes that took the most."""
        month = month or self.this_month()
        view = self.month_view(month)
        act = self._activity(month)
        income = act.pop(self.rta_category(), 0.0)
        spent_rows: list[dict[str, Any]] = []
        total_out = 0.0
        left = view["rta"]
        for g in view["groups"]:
            for c in g["categories"]:
                if c["hidden"]:
                    continue
                left += c["available"]
                spent = -min(0.0, c["activity"])
                if spent > 0.004:
                    total_out += spent
                    spent_rows.append({"id": c["id"], "name": c["name"], "emoji": c["emoji"], "spent": money(spent)})
        spent_rows.sort(key=lambda r: r["spent"], reverse=True)
        return {"month": month, "in": money(income), "out": money(total_out), "left": money(left),
                "rta": view["rta"], "assigned": view["totals"]["assigned"], "top": spent_rows[:3], "count": len(spent_rows)}

    def auto_assign(self, month: str, mode: str = "underfunded") -> dict[str, Any]:
        view = self.month_view(month)
        rta = view["rta"]
        used = 0.0
        prev = add_months(month, -1)
        prev_assigned = {r["category_id"]: r["assigned"] for r in self.db.rows("SELECT category_id, assigned FROM budget_months WHERE month = ?", (prev,))}
        for g in view["groups"]:
            for c in g["categories"]:
                if c["hidden"]:
                    continue
                if mode == "underfunded":
                    want = c["target"]["needed"]
                elif mode == "last_month":
                    want = max(0.0, prev_assigned.get(c["id"], 0.0) - c["assigned"])
                elif mode == "overspent":
                    want = max(0.0, -c["available"])
                elif mode == "reset":
                    self.assign(month, c["id"], 0.0)
                    continue
                else:
                    raise ValidationError("Unknown auto-assign mode")
                want = min(want, max(0.0, rta - used))
                if want >= 0.005:
                    self.assign(month, c["id"], c["assigned"] + want)
                    used += want
        self.log("auto-assign", f"{mode} {used:.2f}")
        out = self.month_view(month)
        out["assigned_now"] = money(used)
        return out

    # ---------------------------------------------------- category admin
    def add_group(self, name: str, color: str = "#545BFE") -> dict[str, Any]:
        name = (name or "").strip()
        if len(name) < 2:
            raise ValidationError("Give the group a name")
        gid = self.db.insert("category_groups", {"name": name, "color": color, "sort": int(self.db.value("SELECT MAX(sort) FROM category_groups", (), 0)) + 1})
        return {"id": gid}

    def add_category(self, group_id: int, name: str, emoji: str = "") -> dict[str, Any]:
        name = (name or "").strip()
        if len(name) < 2:
            raise ValidationError("Give the envelope a name")
        if not self.db.value("SELECT COUNT(*) FROM category_groups WHERE id = ?", (group_id,), 0):
            raise ValidationError("Group not found")
        if self.db.value("SELECT COUNT(*) FROM categories WHERE group_id = ? AND name = ? COLLATE NOCASE", (group_id, name), 0):
            raise ValidationError("This group already has that envelope")
        return {"id": self.db.insert("categories", {"group_id": group_id, "name": name, "emoji": emoji, "sort": int(self.db.value("SELECT MAX(sort) FROM categories WHERE group_id = ?", (group_id,), 0)) + 1})}

    def set_target(self, category_id: int, kind: str, amount: float = 0.0, target_date: str | None = None) -> dict[str, Any]:
        if kind not in TARGETS:
            raise ValidationError("Unknown target type")
        if kind != "none" and amount <= 0:
            raise ValidationError("A target needs an amount above zero")
        if kind == "by_date" and not target_date:
            raise ValidationError("Pick the date for this target")
        self.category(category_id)
        self.db.update("categories", category_id, {"target_kind": kind, "target_amount": money(amount), "target_date": target_date if kind == "by_date" else None})
        return {"ok": True}

    def edit_category(self, category_id: int, name: str | None = None, note: str | None = None, hidden: bool | None = None, emoji: str | None = None) -> dict[str, Any]:
        c = self.category(category_id)
        upd: dict[str, Any] = {}
        if name is not None:
            if len(name.strip()) < 2:
                raise ValidationError("Give the envelope a name")
            upd["name"] = name.strip()
        if note is not None:
            upd["note"] = note
        if emoji is not None:
            upd["emoji"] = emoji
        if hidden is not None:
            if hidden and abs(self.envelopes(self.this_month())["rows"].get(category_id, {"available": 0})["available"]) > 0.004:
                raise ValidationError("Move the money out of this envelope before hiding it")
            upd["hidden"] = int(hidden)
        self.db.update("categories", category_id, upd)
        _ = c
        return {"ok": True}

    def set_note(self, month: str, text: str) -> dict[str, Any]:
        self.db.insert("notes", {"month": month, "text": text.strip(), "created": self.today()})
        return {"ok": True}
