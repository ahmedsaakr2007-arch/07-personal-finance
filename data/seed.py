"""Demo data for Envelope: six months of a believable household, built through the real rules.

    python data/seed.py        rebuild envelope.db
"""

from __future__ import annotations

import os
import random
import sys
from datetime import date, datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from data.database import Database          # noqa: E402
from logic.core import FMT, RTA_NAME, add_months, month_end  # noqa: E402
from logic.hub import EnvelopeHub           # noqa: E402

GROUPS = [
    ("Inflow", "#01744E", [("Ready to Assign", "")]),
    ("Bills", "#8E4EC6", [("Rent", "🏠"), ("Electricity and water", "💡"), ("Internet", "📶"), ("Phone", "📱"), ("Insurance", "🛡️"), ("Streaming", "🎬"), ("Debt payments", "🏦")]),
    ("Everyday", "#545BFE", [("Groceries", "🛒"), ("Dining out", "🍽️"), ("Transport", "🚌"), ("Fuel", "⛽"), ("Household", "🧴")]),
    ("Goals", "#01744E", [("Emergency fund", "🧯"), ("Vacation", "🏝️"), ("New laptop", "💻"), ("Car repairs", "🔧")]),
    ("Fun", "#E5A100", [("Entertainment", "🎟️"), ("Hobbies", "🎨"), ("Gifts", "🎁")]),
    ("Health", "#C0392B", [("Gym", "🏋️"), ("Pharmacy", "💊"), ("Doctor", "🩺")]),
]
ASSIGN = {"Rent": 1250, "Electricity and water": 140, "Internet": 45, "Phone": 35, "Insurance": 120, "Streaming": 28, "Debt payments": 550, "Groceries": 560, "Dining out": 190,
          "Transport": 80, "Fuel": 120, "Household": 70, "Emergency fund": 300, "Vacation": 200, "New laptop": 150, "Car repairs": 60, "Entertainment": 60, "Hobbies": 50,
          "Gifts": 40, "Gym": 30, "Pharmacy": 25, "Doctor": 30}
TARGETS = {"Rent": ("monthly", 1250, None), "Electricity and water": ("monthly", 140, None), "Internet": ("monthly", 45, None), "Phone": ("monthly", 35, None), "Insurance": ("monthly", 120, None),
           "Groceries": ("spending", 560, None), "Dining out": ("spending", 190, None), "Fuel": ("spending", 120, None), "Gym": ("monthly", 30, None), "Streaming": ("monthly", 28, None),
           "Emergency fund": ("by_date", 6000, "{y1}-12-31"), "Vacation": ("by_date", 1800, "{y1}-07-01"), "New laptop": ("by_date", 1400, "{y1}-05-01"), "Car repairs": ("monthly", 60, None)}
EMOJI_PLACES = {
    "Groceries": [("Carrefour", 30, 95), ("Spinneys", 20, 70), ("Local market", 8, 30), ("Metro Market", 25, 85)],
    "Dining out": [("Cilantro Cafe", 6, 14), ("Zooba", 9, 24), ("Pizza Hut", 14, 38), ("Starbucks", 4, 9), ("Sushi House", 28, 70)],
    "Transport": [("Uber", 4, 18), ("Metro card", 5, 12), ("Careem", 5, 20)],
    "Fuel": [("Shell", 30, 55), ("Mobil", 28, 52)],
    "Household": [("IKEA", 12, 80), ("Home Depot", 9, 60)],
    "Entertainment": [("Cinema City", 9, 28), ("Steam", 8, 40)],
    "Hobbies": [("Art Supply Co", 10, 45), ("Bookstore", 8, 35)],
    "Gifts": [("Gift Shop", 15, 60)],
    "Pharmacy": [("Seif Pharmacy", 6, 30)],
    "Doctor": [("City Clinic", 25, 70)],
}
HOLDINGS = [("VTI", "Total US market ETF", 38.5, 7400, 236.4, "Stocks", 0.9), ("VXUS", "Total international ETF", 60, 3300, 62.8, "Stocks", 0.5), ("BND", "Total bond ETF", 40, 2950, 72.3, "Bonds", -0.1),
            ("AAPL", "Apple Inc.", 12, 1980, 189.5, "Stocks", 1.4), ("GLD", "Gold ETF", 6, 1150, 214.1, "Commodities", 0.7)]


def seed(path: str | None = None, months: int = 6, quiet: bool = False) -> None:
    db = Database(path)
    db.init_schema()
    con = db.connect()
    con.execute("PRAGMA synchronous = OFF")
    con.execute("PRAGMA journal_mode = MEMORY")
    rng = random.Random(2026)
    hub = EnvelopeHub(db)
    today = date.today()
    this = today.strftime("%Y-%m")
    first = add_months(this, -(months - 1))
    y1 = str(int(this[:4]) + (1 if int(this[5:7]) > 6 else 0))
    cat: dict[str, int] = {}
    for gi, (g, color, cats) in enumerate(GROUPS):
        gid = db.insert("category_groups", {"name": g, "color": color, "sort": gi})
        for ci, (c, emoji) in enumerate(cats):
            cat[c] = db.insert("categories", {"group_id": gid, "name": c, "emoji": emoji, "sort": ci})
    for name, (kind, amt, when) in TARGETS.items():
        hub.set_target(cat[name], kind, amt, when.format(y1=y1) if when else None)

    def acct(name: str, kind: str, opening: float = 0.0, inst: str = "", color: str = "#545BFE", apr: float = 0, mn: float = 0) -> int:
        a = hub.add_account(name, kind, opening, institution=inst, color=color, apr=apr, min_payment=mn)
        db.run("UPDATE transactions SET day = ? WHERE account_id = ? AND memo = 'Opening balance'", (first + "-01", a["id"]))
        return int(a["id"])

    chk = acct("Everyday Checking", "checking", 2400, "Nile Bank", "#545BFE")
    sav = acct("High-yield Savings", "savings", 6000, "Nile Bank", "#41D298")
    cash = acct("Cash wallet", "cash", 150, "", "#E5A100")
    visa = acct("Visa Rewards", "credit", 0, "Delta Card", "#0E8FA3", 21.9, 35)
    store = acct("Store Card", "credit", 0, "Home Store", "#C0392B", 24.9, 25)
    car = acct("Car Loan", "loan", -9800, "Auto Finance", "#727484")
    stu = acct("Student Loan", "loan", -12400, "State Loans", "#727484")
    brk = acct("Brokerage", "investment", 0, "Index Broker", "#01744E")
    carv = acct("Car value", "asset", 11000, "", "#AEE865")
    db.insert("loans", {"account_id": car, "rate": 5.9, "term_months": 60, "payment": 310, "start_day": add_months(first, -24) + "-01", "original": 15000, "extra": 50})
    db.insert("loans", {"account_id": stu, "rate": 4.5, "term_months": 120, "payment": 190, "start_day": add_months(first, -36) + "-01", "original": 14000, "extra": 0})
    for sym, name, units, cost, price, cls, drift in HOLDINGS:
        db.insert("holdings", {"account_id": brk, "symbol": sym, "name": name, "units": units, "cost": cost, "price": price, "class": cls})
        p = price * (1 - drift / 10)
        for i in range(12, -1, -1):
            d = (today - timedelta(days=i * 14)).strftime(FMT)
            p = p * (1 + rng.uniform(-0.02, 0.025) + drift / 1000)
            db.run("INSERT OR REPLACE INTO price_history (symbol, day, price) VALUES (?, ?, ?)", (sym, d, round(p if i else price, 2)))
    for text, c, flag in (("Netflix", "Streaming", ""), ("Spotify", "Streaming", ""), ("Shell", "Fuel", ""), ("Mobil", "Fuel", ""), ("Carrefour", "Groceries", ""), ("Spinneys", "Groceries", ""),
                          ("Uber", "Transport", ""), ("Careem", "Transport", ""), ("Seif", "Pharmacy", ""), ("Gym", "Gym", "")):
        db.insert("rules", {"contains": text, "category_id": cat[c], "flag": flag})

    def ds(m: str, d: int) -> str:
        return f"{m}-{min(d, int(month_end(m)[8:])):02d}"

    cut = (today - timedelta(days=9)).strftime(FMT)
    mlist = [add_months(first, i) for i in range(months)]
    for mi, m in enumerate(mlist):
        # income
        salary = 3900 + (150 if mi >= 3 else 0)
        if ds(m, 1) <= today.strftime(FMT):
            hub.add_transaction(chk, ds(m, 1), "Nile Tech Salary", salary, hub.rta_category(), "Salary", "cleared")
            if rng.random() < 0.5:
                hub.add_transaction(chk, ds(m, rng.randint(8, 22)), "Freelance client", rng.choice([250, 380, 520]), hub.rta_category(), "Side project", "cleared")
        # assignments
        for c, amt in ASSIGN.items():
            bump = 1.0 + rng.uniform(-0.05, 0.05) if c in ("Groceries", "Dining out", "Fuel") else 1.0
            extra = 0
            if mi == 0 and c == "Emergency fund":
                extra = 4800
            if mi == 0 and c == "Vacation":
                extra = 900
            db.insert("budget_months", {"month": m, "category_id": cat[c], "assigned": round(amt * bump + extra, 2)})
        if mi == 0:
            for c in ("New laptop", "Car repairs"):
                db.run("UPDATE budget_months SET assigned = assigned + 400 WHERE month = ? AND category_id = ?", (m, cat[c]))
        # bills and spending
        bills = [(1, chk, "Landlord Ahmed", -1250, "Rent"), (5, chk, "City Power and Water", -rng.uniform(110, 175), "Electricity and water"), (7, chk, "Fast Fiber", -45, "Internet"),
                 (9, chk, "Orange Mobile", -35, "Phone"), (12, chk, "Safe Insure", -120, "Insurance"), (14, visa, "Netflix", -15.99, "Streaming"), (16, visa, "Spotify", -9.99, "Streaming"),
                 (3, chk, "Iron Gym", -30, "Gym")]
        for d, a, payee, amt, c in bills:
            day = ds(m, d)
            if day <= cut:
                hub.add_transaction(a, day, payee, round(amt, 2), cat[c], "", "cleared")
        for c, places in EMOJI_PLACES.items():
            n = {"Groceries": 9, "Dining out": 7, "Transport": 8, "Fuel": 3, "Household": 2, "Entertainment": 2, "Hobbies": 1, "Gifts": 1, "Pharmacy": 2, "Doctor": 1}[c]
            for _ in range(n):
                d = rng.randint(1, 28)
                day = ds(m, d)
                if day > cut:
                    continue
                pl, lo, hi = rng.choice(places)
                a = rng.choice([visa, visa, chk, chk, cash, store]) if c not in ("Household",) else rng.choice([store, visa, chk])
                if a == cash and (c in ("Household", "Doctor", "Gifts") or hi > 40):
                    a = chk
                if c == "Transport" and rng.random() < 0.4:
                    a = cash
                hub.add_transaction(a, day, pl, -round(rng.uniform(lo, hi), 2), None if rng.random() < 0.7 else cat[c], "", "cleared")
        # transfers
        if ds(m, 2) <= cut:
            hub.add_transfer(chk, sav, ds(m, 2), 400, "Monthly saving")
            hub.add_transfer(chk, cash, ds(m, 2), 90, "Cash withdrawal")
        if ds(m, 4) <= cut:
            hub.add_transfer(chk, car, ds(m, 4), 360, "Car loan", cat["Debt payments"])
            hub.add_transfer(chk, stu, ds(m, 4), 190, "Student loan", cat["Debt payments"])
        for card in (visa, store):
            bal = -hub.balance(card, upto=ds(m, 24))
            if bal > 20 and ds(m, 25) <= cut:
                hub.add_transfer(chk, card, ds(m, 25), round(bal * (0.85 if rng.random() < 0.5 else 1.0), 2), "Card payment")
        if mi == 2:   # a split shopping trip
            t = hub.add_transaction(visa, ds(m, 18), "Carrefour", -126.4, None, "Weekly shop plus cleaning", "cleared")
            hub.split_transaction(t["id"], [{"category_id": cat["Groceries"], "amount": -96.4}, {"category_id": cat["Household"], "amount": -30.0}])
        if mi == 3:
            hub.add_transaction(chk, ds(m, 20), "Auto Care Garage", -285, cat["Car repairs"], "New brakes", "cleared")
        if mi == 4:
            hub.add_transaction(visa, ds(m, 11), "Cairo Airways", -640, cat["Vacation"], "Flights", "cleared")
            hub.add_transaction(visa, ds(m, 11), "Cairo Airways", -20, cat["Vacation"], "Seat choice", "cleared")
    # the account state at the cut: reconcile checking and savings
    db.run("UPDATE transactions SET cleared = 'cleared' WHERE day <= ? AND cleared = 'uncleared'", (cut,))
    for a in (chk, sav, visa):
        info = hub.reconcile_info(a)
        hub.reconcile(a, info["cleared"], (today - timedelta(days=10)).strftime(FMT))
    # the last days: uncleared rows and rows waiting for approval
    last = [(chk, "Carrefour", -48.2), (visa, "Starbucks", -5.6), (visa, "Uber", -9.4), (cash, "Local market", -12.0), (chk, "Shell", -41.0), (visa, "Cilantro Cafe", -11.8), (chk, "Pizza Hut", -27.5)]
    for i, (a, payee, amt) in enumerate(last):
        day = (today - timedelta(days=max(0, 7 - i))).strftime(FMT)
        hub.add_transaction(a, day, payee, amt, None, "", "uncleared", approved=i < 3)
    hub.add_transaction(chk, (today - timedelta(days=2)).strftime(FMT), "Mystery Shop", -33.0, None, "Needs a category", "uncleared", approved=False)
    # recurring
    for payee, a, amt, freq, c, auto in (("Landlord Ahmed", chk, -1250, "monthly", "Rent", 1), ("Nile Tech Salary", chk, salary, "monthly", RTA_NAME, 1), ("Netflix", visa, -15.99, "monthly", "Streaming", 1),
                                         ("Spotify", visa, -9.99, "monthly", "Streaming", 1), ("Fast Fiber", chk, -45, "monthly", "Internet", 0), ("Orange Mobile", chk, -35, "monthly", "Phone", 0),
                                         ("Safe Insure", chk, -120, "monthly", "Insurance", 0), ("Iron Gym", chk, -30, "monthly", "Gym", 0), ("Year pass Museum", chk, -90, "yearly", "Entertainment", 0)):
        d = int({"Landlord Ahmed": 1, "Nile Tech Salary": 1, "Netflix": 14, "Spotify": 16, "Fast Fiber": 7, "Orange Mobile": 9, "Safe Insure": 12, "Iron Gym": 3}.get(payee, 21))
        nxt = ds(this, d)
        if nxt <= today.strftime(FMT):
            nxt = ds(add_months(this, 1), d)
        db.insert("recurring", {"account_id": a, "payee_id": hub.payee_id(payee), "category_id": cat[c], "amount": amt, "frequency": freq, "next_date": nxt, "auto": auto})
    # net worth history
    for i in range(12, 0, -1):
        d = (today - timedelta(days=i * 30)).strftime(FMT)
        k = 12 - i
        db.run("INSERT OR REPLACE INTO net_worth_snapshots (day, assets, debts) VALUES (?, ?, ?)", (d, round(15200 + k * 520 + rng.uniform(-250, 250), 2), round(23500 - k * 330 + rng.uniform(-60, 60), 2)))
    hub.snapshot()
    hub.db.insert("notes", {"month": this, "text": "Goal: finish the month with the emergency fund on track.", "created": today.strftime(FMT)})
    db.close()
    if not quiet:
        print("Seeded", path or db.path)
    _ = datetime


if __name__ == "__main__":
    seed()
