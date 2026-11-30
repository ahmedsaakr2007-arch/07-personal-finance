"""Tests of the Envelope rules (R1-R20) on a small hand-made budget and on the seeded demo data."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from data.database import Database          # noqa: E402
from data.seed import seed                  # noqa: E402
from logic.exceptions import ValidationError  # noqa: E402
from logic.hub import EnvelopeHub           # noqa: E402

TODAY = date.today().strftime("%Y-%m-%d")
MONTH = TODAY[:7]


def fresh() -> tuple[EnvelopeHub, dict[str, int]]:
    path = os.path.join(tempfile.mkdtemp(), "t.db")
    db = Database(path)
    db.init_schema()
    hub = EnvelopeHub(db)
    ids: dict[str, int] = {}
    hub.add_category(int(hub.add_group("Inflow")["id"]), "Ready to Assign")
    ids["grp"] = int(hub.add_group("Bills")["id"])
    ids["rent"] = int(hub.add_category(ids["grp"], "Rent")["id"])
    ids["food"] = int(hub.add_category(ids["grp"], "Food")["id"])
    ids["chk"] = int(hub.add_account("Checking", "checking", 1000)["id"])
    return hub, ids


class RuleTests(unittest.TestCase):
    def test_r1_r2_opening_balance_waits_in_ready_to_assign(self):
        hub, ids = fresh()
        self.assertEqual(hub.month_view(MONTH)["rta"], 1000.0)
        hub.assign(MONTH, ids["rent"], 400)
        self.assertEqual(hub.month_view(MONTH)["rta"], 600.0)

    def test_r3_available_rolls_over(self):
        hub, ids = fresh()
        hub.assign(MONTH, ids["food"], 300)
        hub.add_transaction(ids["chk"], TODAY, "Shop", -120, ids["food"])
        row = [c for g in hub.month_view(MONTH)["groups"] for c in g["categories"] if c["id"] == ids["food"]][0]
        self.assertEqual(row["available"], 180.0)

    def test_r4_overspending_is_flagged(self):
        hub, ids = fresh()
        hub.assign(MONTH, ids["food"], 50)
        hub.add_transaction(ids["chk"], TODAY, "Shop", -80, ids["food"])
        view = hub.month_view(MONTH)
        self.assertEqual(view["overspent"], 1)

    def test_r6_transfer_writes_two_linked_rows(self):
        hub, ids = fresh()
        sav = int(hub.add_account("Savings", "savings", 0)["id"])
        hub.add_transfer(ids["chk"], sav, TODAY, 200)
        rows = hub.register(sav)["rows"]
        self.assertEqual(rows[0]["amount"], 200.0)
        self.assertEqual(hub.accounts()[0]["balance"], 800.0)

    def test_r8_tracking_account_never_uses_categories(self):
        hub, ids = fresh()
        loan = int(hub.add_account("Car loan", "loan", -5000)["id"])
        self.assertEqual(hub.month_view(MONTH)["rta"], 1000.0)
        with self.assertRaises(ValidationError):
            hub.split_transaction(hub.add_transaction(loan, TODAY, "Bank", -10)["id"], [{"category_id": ids["food"], "amount": -5}, {"category_id": ids["rent"], "amount": -5}])

    def test_r9_split_must_add_up(self):
        hub, ids = fresh()
        t = hub.add_transaction(ids["chk"], TODAY, "Mall", -100, None)
        with self.assertRaises(ValidationError):
            hub.split_transaction(t["id"], [{"category_id": ids["food"], "amount": -60}, {"category_id": ids["rent"], "amount": -30}])
        hub.split_transaction(t["id"], [{"category_id": ids["food"], "amount": -60}, {"category_id": ids["rent"], "amount": -40}])
        self.assertEqual(hub.transaction(t["id"])["split"], 1)

    def test_r10_r11_reconciled_rows_are_locked(self):
        hub, ids = fresh()
        t = hub.add_transaction(ids["chk"], TODAY, "Shop", -25, ids["food"], "", "cleared")
        res = hub.reconcile(ids["chk"], 970.0)
        self.assertEqual(res["adjustment"], -5.0)
        with self.assertRaises(ValidationError):
            hub.delete_transaction(t["id"])

    def test_r12_targets_report_needed_amount(self):
        hub, ids = fresh()
        hub.set_target(ids["rent"], "monthly", 500)
        row = [c for g in hub.month_view(MONTH)["groups"] for c in g["categories"] if c["id"] == ids["rent"]][0]
        self.assertEqual(row["target"]["needed"], 500.0)
        hub.assign(MONTH, ids["rent"], 500)
        row = [c for g in hub.month_view(MONTH)["groups"] for c in g["categories"] if c["id"] == ids["rent"]][0]
        self.assertEqual(row["target"]["state"], "funded")
        with self.assertRaises(ValidationError):
            hub.set_target(ids["rent"], "by_date", 100)

    def test_r13_closed_account_needs_zero_balance(self):
        hub, ids = fresh()
        with self.assertRaises(ValidationError):
            hub.close_account(ids["chk"])

    def test_r14_rules_set_the_category(self):
        hub, ids = fresh()
        hub.add_rule("Carrefour", ids["food"])
        t = hub.add_transaction(ids["chk"], TODAY, "Carrefour Maadi", -30, None)
        self.assertEqual(hub.transaction(t["id"])["category_id"], ids["food"])

    def test_r16_extra_payments_shorten_a_loan(self):
        hub = seeded()
        loan = hub.loans()[0]
        self.assertLess(loan["months_with_extra"], loan["months_left"])

    def test_r17_debt_plan_orders(self):
        hub = seeded()
        snow = hub.debt_plan("snowball", 100)["order"]
        aval = hub.debt_plan("avalanche", 100)["order"]
        self.assertEqual(snow[0]["balance"], min(o["balance"] for o in snow))
        self.assertEqual(aval[0]["rate"], max(o["rate"] for o in aval))

    def test_r19_net_worth_adds_assets_minus_debts(self):
        hub = seeded()
        nw = hub.net_worth()["now"]
        self.assertAlmostEqual(nw["assets"] - nw["debts"], nw["net"], places=2)

    def test_r20_bad_rows_are_refused(self):
        hub, ids = fresh()
        with self.assertRaises(ValidationError):
            hub.add_transaction(ids["chk"], "not a date", "X", -5, None)
        with self.assertRaises(ValidationError):
            hub.add_transaction(ids["chk"], TODAY, "X", 0, None)

    def test_csv_import_skips_duplicates(self):
        hub, ids = fresh()
        text = "date,payee,amount\n%s,Cafe,-4.50\n%s,Cafe,-4.50\nbad,Cafe,2\n" % (TODAY, TODAY)
        r = hub.import_csv(ids["chk"], text)
        self.assertEqual(r["added"], 1)
        self.assertEqual(hub.import_csv(ids["chk"], text)["added"], 0)


_SEEDED: list[EnvelopeHub] = []


def seeded() -> EnvelopeHub:
    if not _SEEDED:
        path = os.path.join(tempfile.mkdtemp(), "s.db")
        seed(path)
        _SEEDED.append(EnvelopeHub(Database(path)))
    return _SEEDED[0]


class SeedTests(unittest.TestCase):
    def test_demo_data_is_rich(self):
        hub = seeded()
        self.assertGreaterEqual(len(hub.accounts()), 8)
        self.assertGreaterEqual(hub.register(None, limit=1)["count"], 250)
        self.assertGreaterEqual(len(hub.recurring_list()), 6)
        self.assertGreaterEqual(len(hub.portfolio()["holdings"]), 3)

    def test_ready_to_assign_is_not_negative(self):
        self.assertGreaterEqual(seeded().month_view()["rta"], 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
