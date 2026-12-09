"""Tests for the per-envelope rollover switch, the month rollover action and the month summary."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from data.database import Database          # noqa: E402
from logic.core import add_months            # noqa: E402
from logic.hub import EnvelopeHub           # noqa: E402

TODAY = date.today().strftime("%Y-%m-%d")
MONTH = TODAY[:7]
NEXT = add_months(MONTH, 1)


def fresh() -> tuple[EnvelopeHub, dict[str, int]]:
    db = Database(os.path.join(tempfile.mkdtemp(), "t.db"))
    db.init_schema()
    hub = EnvelopeHub(db)
    ids: dict[str, int] = {}
    hub.add_category(int(hub.add_group("Inflow")["id"]), "Ready to Assign")
    ids["grp"] = int(hub.add_group("Bills")["id"])
    ids["rent"] = int(hub.add_category(ids["grp"], "Rent")["id"])
    ids["food"] = int(hub.add_category(ids["grp"], "Food")["id"])
    ids["chk"] = int(hub.add_account("Checking", "checking", 1000)["id"])
    return hub, ids


def row_of(hub: EnvelopeHub, month: str, cid: int) -> dict:
    return [c for g in hub.month_view(month)["groups"] for c in g["categories"] if c["id"] == cid][0]


class CarryTests(unittest.TestCase):
    def test_carry_on_keeps_the_leftover_in_the_envelope(self):
        hub, ids = fresh()
        hub.assign(MONTH, ids["food"], 300)
        hub.add_transaction(ids["chk"], TODAY, "Shop", -120, ids["food"])
        self.assertEqual(row_of(hub, NEXT, ids["food"])["before"], 180.0)

    def test_carry_off_sends_the_leftover_back_to_ready_to_assign(self):
        hub, ids = fresh()
        hub.assign(MONTH, ids["food"], 300)
        hub.add_transaction(ids["chk"], TODAY, "Shop", -120, ids["food"])
        hub.set_carry(ids["food"], False)
        self.assertEqual(row_of(hub, NEXT, ids["food"])["before"], 0.0)
        self.assertEqual(hub.month_view(NEXT)["rta"], 1000.0 - 300 + 180)

    def test_rollover_moves_the_leftover_now(self):
        hub, ids = fresh()
        hub.assign(MONTH, ids["food"], 300)
        hub.add_transaction(ids["chk"], TODAY, "Shop", -120, ids["food"])
        hub.set_carry(ids["food"], False)
        out = hub.rollover_month(MONTH)
        self.assertEqual(out["moved"], 180.0)
        self.assertEqual(out["released_from"], ["Food"])
        self.assertEqual(row_of(hub, MONTH, ids["food"])["available"], 0.0)
        self.assertEqual(out["rta"], 1000.0 - 300 + 180)

    def test_rollover_ignores_envelopes_that_carry_over(self):
        hub, ids = fresh()
        hub.assign(MONTH, ids["food"], 300)
        out = hub.rollover_month(MONTH)
        self.assertEqual(out["moved"], 0.0)
        self.assertEqual(row_of(hub, MONTH, ids["food"])["available"], 300.0)

    def test_overspending_still_never_carries(self):
        hub, ids = fresh()
        hub.assign(MONTH, ids["food"], 50)
        hub.add_transaction(ids["chk"], TODAY, "Shop", -80, ids["food"])
        self.assertEqual(row_of(hub, NEXT, ids["food"])["before"], 0.0)


class SummaryTests(unittest.TestCase):
    def test_summary_adds_up_the_month(self):
        hub, ids = fresh()
        hub.assign(MONTH, ids["food"], 300)
        hub.assign(MONTH, ids["rent"], 400)
        hub.add_transaction(ids["chk"], TODAY, "Shop", -120, ids["food"])
        hub.add_transaction(ids["chk"], TODAY, "Landlord", -400, ids["rent"])
        s = hub.month_summary(MONTH)
        self.assertEqual(s["out"], 520.0)
        self.assertEqual([t["name"] for t in s["top"]], ["Rent", "Food"])
        self.assertEqual(s["left"], hub.month_view(MONTH)["rta"] + row_of(hub, MONTH, ids["food"])["available"] + row_of(hub, MONTH, ids["rent"])["available"])

    def test_summary_names_three_envelopes_at_most(self):
        hub, ids = fresh()
        extra = int(hub.add_category(ids["grp"], "Fuel")["id"])
        fourth = int(hub.add_category(ids["grp"], "Fun")["id"])
        for cid, amt in ((ids["food"], -10), (ids["rent"], -20), (extra, -30), (fourth, -40)):
            hub.add_transaction(ids["chk"], TODAY, "Shop", amt, cid)
        s = hub.month_summary(MONTH)
        self.assertEqual(len(s["top"]), 3)
        self.assertEqual([t["name"] for t in s["top"]], ["Fun", "Fuel", "Rent"])


if __name__ == "__main__":
    unittest.main()
