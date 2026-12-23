"""UI tier: the JSON actions the web page calls. Each one is a thin wrapper over EnvelopeHub."""

from __future__ import annotations

from typing import Any, Callable

from logic.exceptions import ValidationError
from logic.hub import EnvelopeHub


def _int(value: Any, default: int | None = None) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _f(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _month(body: dict) -> str:
    """The month is required: it is the one field every budget action needs."""
    month = (body.get("month") or "").strip()
    if not month:
        raise ValidationError("Pick a month first")
    return month


def _need_int(body: dict, key: str) -> int:
    """A required whole number, reported as a 400 rather than a 500."""
    value = _int(body.get(key))
    if value is None:
        raise ValidationError("Missing or invalid field: " + key)
    return value


def build_routes(hub: EnvelopeHub) -> dict[str, Callable[[dict, dict], Any]]:
    def add_tx(q: dict, b: dict) -> Any:
        return hub.add_transaction(int(b["account_id"]), b.get("day", ""), b.get("payee", ""), _f(b.get("amount")), _int(b.get("category_id")), b.get("memo", ""),
                                   b.get("cleared", "uncleared"), b.get("flag", ""))

    def edit_tx(q: dict, b: dict) -> Any:
        fields = {k: v for k, v in b.items() if k in ("day", "amount", "payee", "memo", "flag", "category_id", "approved", "cleared")}
        if "amount" in fields:
            fields["amount"] = _f(fields["amount"])
        return hub.edit_transaction(int(b["id"]), **fields)

    def register(q: dict, b: dict) -> Any:
        return hub.register(_int(q.get("account_id")), q.get("q", ""), _int(q.get("category_id")), q.get("start", ""), q.get("end", ""), q.get("cleared", ""), q.get("pending") == "1", int(q.get("limit", 400)))

    def signin(q: dict, b: dict) -> Any:
        """The demo account the listing hands out. Nothing changes here."""
        if not (str(b.get("user", "")).strip().lower() == "demo" and str(b.get("pass", "")) == "demo1234"):
            raise ValidationError("Wrong username or password.")
        return {"ok": True}

    return {
        "/api/signin": signin,
        # overview and accounts
        "/api/overview": lambda q, b: hub.overview(),
        "/api/accounts": lambda q, b: hub.accounts(),
        "/api/account/add": lambda q, b: hub.add_account(b.get("name", ""), b.get("kind", ""), _f(b.get("opening")), None, b.get("institution", ""), b.get("color", "#545BFE"), _f(b.get("apr")), _f(b.get("min_payment"))),
        "/api/account/close": lambda q, b: hub.close_account(int(b["id"]), bool(b.get("closed", True))),
        "/api/reconcile/info": lambda q, b: hub.reconcile_info(int(q["account_id"])),
        "/api/reconcile": lambda q, b: hub.reconcile(int(b["account_id"]), _f(b.get("statement_balance")), b.get("day", "")),
        # transactions
        "/api/register": register,
        "/api/tx": lambda q, b: hub.transaction(int(q["id"])),
        "/api/tx/add": add_tx,
        "/api/tx/edit": edit_tx,
        "/api/tx/delete": lambda q, b: hub.delete_transaction(int(b["id"])),
        "/api/tx/bulk": lambda q, b: hub.bulk([int(i) for i in b.get("ids", [])], b.get("action", ""), b.get("value")),
        "/api/tx/split": lambda q, b: hub.split_transaction(int(b["id"]), b.get("lines", [])),
        "/api/tx/unsplit": lambda q, b: hub.unsplit(int(b["id"]), _int(b.get("category_id"))),
        "/api/transfer": lambda q, b: hub.add_transfer(int(b["from_id"]), int(b["to_id"]), b.get("day", ""), _f(b.get("amount")), b.get("memo", ""), _int(b.get("category_id"))),
        "/api/import": lambda q, b: hub.import_csv(int(b["account_id"]), b.get("text", "")),
        "/api/payees": lambda q, b: hub.payees(),
        "/api/rules": lambda q, b: hub.rules(),
        "/api/rule/add": lambda q, b: hub.add_rule(b.get("contains", ""), int(b["category_id"]), b.get("flag", "")),
        "/api/rule/toggle": lambda q, b: hub.toggle_rule(int(b["id"])),
        "/api/rule/delete": lambda q, b: hub.delete_rule(int(b["id"])),
        # budget
        "/api/budget": lambda q, b: hub.month_view(q.get("month", "")),
        "/api/category": lambda q, b: hub.category_detail(int(q["id"]), q.get("month", hub.this_month())),
        "/api/assign": lambda q, b: hub.assign(_month(b), _need_int(b, "category_id"), _f(b.get("amount"))),
        "/api/move": lambda q, b: hub.move_money(_month(b), _need_int(b, "from_id"), _need_int(b, "to_id"), _f(b.get("amount"))),
        "/api/autoassign": lambda q, b: hub.auto_assign(_month(b), b.get("mode", "underfunded")),
        "/api/category/carry": lambda q, b: hub.set_carry(int(b["id"]), bool(b.get("carry_over"))),
        "/api/month/rollover": lambda q, b: hub.rollover_month(b.get("month", "")),
        "/api/month/summary": lambda q, b: hub.month_summary(q.get("month", "")),
        "/api/group/add": lambda q, b: hub.add_group(b.get("name", ""), b.get("color", "#545BFE")),
        "/api/category/add": lambda q, b: hub.add_category(int(b["group_id"]), b.get("name", ""), b.get("emoji", "")),
        "/api/category/edit": lambda q, b: hub.edit_category(int(b["id"]), b.get("name"), b.get("note"), b.get("hidden"), b.get("emoji")),
        "/api/target": lambda q, b: hub.set_target(int(b["category_id"]), b.get("kind", "none"), _f(b.get("amount")), b.get("date")),
        "/api/note": lambda q, b: hub.set_note(b["month"], b.get("text", "")),
        # planning
        "/api/recurring": lambda q, b: hub.recurring_list(),
        "/api/recurring/add": lambda q, b: hub.add_recurring(int(b["account_id"]), b.get("payee", ""), _f(b.get("amount")), b.get("frequency", "monthly"), b.get("next_date", ""), _int(b.get("category_id")), b.get("memo", ""), bool(b.get("auto"))),
        "/api/recurring/post": lambda q, b: hub.post_recurring(int(b["id"])),
        "/api/recurring/toggle": lambda q, b: hub.toggle_recurring(int(b["id"])),
        "/api/loans": lambda q, b: hub.loans(),
        "/api/loan": lambda q, b: hub.loan_schedule(int(q["id"]), _f(q["extra"]) if "extra" in q else None),
        "/api/loan/extra": lambda q, b: hub.set_loan_extra(int(b["id"]), _f(b.get("extra"))),
        "/api/debt": lambda q, b: hub.debt_plan(q.get("method", "snowball"), _f(q.get("extra"))),
        "/api/portfolio": lambda q, b: hub.portfolio(),
        "/api/price": lambda q, b: hub.update_price(b.get("symbol", ""), _f(b.get("price"))),
        "/api/networth": lambda q, b: hub.net_worth(),
        "/api/age": lambda q, b: hub.age_of_money(),
        "/api/report/spending": lambda q, b: hub.spending_report(q["start"], q["end"]),
        "/api/report/income": lambda q, b: hub.income_expense(int(q.get("months", 12))),
        "/api/report/trends": lambda q, b: hub.trends(int(q.get("months", 6))),
        "/api/search": lambda q, b: hub.search(q.get("q", "")),
    }
