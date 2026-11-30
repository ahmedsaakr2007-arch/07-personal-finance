"""Regenerate the four Envelope diagrams (needs Graphviz `dot` and matplotlib).

    python docs/make_diagrams.py
"""

from __future__ import annotations

import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = "DejaVu Sans"
HEAD = f'bgcolor="white"; node [fontname="{FONT}", fontsize=11]; edge [fontname="{FONT}", fontsize=9, color="#54657a"];'

USE_CASE = f"""digraph usecase {{ rankdir=LR; {HEAD}
  user [label="Budgeter", shape=box, style="rounded,filled", fillcolor="#E4E6FF"];
  node [shape=ellipse, style=filled, fillcolor="white", color="#545BFE"];
  a1 [label="Assign money to envelopes"]; a2 [label="Move money, cover overspending"]; a3 [label="Set goals (monthly, weekly, by date)"];
  b1 [label="Add, split, transfer, import"]; b2 [label="Approve, clear, reconcile"]; b3 [label="Rules and payees"];
  c1 [label="Scheduled bills and income"]; c2 [label="Loans and debt payoff plan"]; c3 [label="Investments and prices"];
  d1 [label="Spending, income, trends reports"]; d2 [label="Net worth and age of money"];
  user -> a1; user -> a2; user -> a3; user -> b1; user -> b2; user -> b3; user -> c1; user -> c2; user -> c3; user -> d1; user -> d2;
}}"""

DATA_FLOW = f"""digraph dfd {{ rankdir=LR; {HEAD}
  user [label="Budgeter", shape=box];
  web [label="Browser app\\n(HTML, CSS, JS)", shape=ellipse, style=filled, fillcolor="#E4E6FF"];
  api [label="JSON API\\n(47 routes)", shape=ellipse, style=filled, fillcolor="#BDF2DB"];
  hub [label="EnvelopeHub\\nrules R1-R20", shape=ellipse, style=filled, fillcolor="#FDF3D2"];
  db [label="SQLite\\n21 tables", shape=cylinder, style=filled, fillcolor="#E6E1D0"];
  user -> web [label="clicks"]; web -> api [label="fetch"]; api -> hub [label="call"]; hub -> db [label="SQL"]; db -> hub; hub -> api; api -> web [label="JSON"];
}}"""

ACTIVITY = f"""digraph act {{ rankdir=TB; {HEAD} node [shape=box, style="rounded,filled", fillcolor="white", color="#545BFE"];
  subgraph cluster_u {{ label="Budgeter"; style=filled; fillcolor="#F1F2FF"; a1 [label="Get paid: income row"]; a2 [label="Assign Ready to Assign to categories"]; a3 [label="Spend: add transaction"]; a4 [label="Review and approve"]; a5 [label="Reconcile with the bank"]; }}
  subgraph cluster_s {{ label="System"; style=filled; fillcolor="#EAF8F1"; b1 [label="R1, R2: money waits in Ready to Assign"]; b2 [label="R3, R4: available rolls over, overspending flagged"]; b3 [label="R5: card spending moves to the payment envelope"]; b4 [label="R10, R11: lock rows, add adjustment"]; }}
  a1 -> b1 -> a2 -> b2 -> a3 -> b3 -> a4 -> a5 -> b4;
}}"""

def render_dot(name: str, src: str) -> None:
    path = os.path.join(HERE, name + ".dot")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(src)
    subprocess.run(["dot", "-Tpng", "-Gdpi=130", path, "-o", os.path.join(HERE, name + ".png")], check=True)


def sequence() -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    actors = ["Budgeter", "Browser", "API", "EnvelopeHub", "SQLite"]
    msgs = [(0, 1, "type amount in Assigned"), (1, 2, "POST /api/assign"), (2, 3, "assign()"), (3, 4, "UPDATE budget_months"), (4, 3, "rows"), (3, 2, "new month view"), (2, 1, "JSON"), (1, 0, "pill and Ready to Assign update"), (0, 1, "add transaction"), (1, 2, "POST /api/tx/add"), (2, 3, "add_transaction()"), (3, 4, "rules, card envelope move"), (3, 2, "row"), (2, 1, "JSON")]
    fig, ax = plt.subplots(figsize=(11, 7))
    for i, a in enumerate(actors):
        ax.text(i, 0.3, a, ha="center", fontsize=11, bbox=dict(boxstyle="round", fc="#E4E6FF", ec="#545BFE"))
        ax.plot([i, i], [0, -len(msgs) - 0.5], color="#9ca3af", lw=1, ls="--")
    for n, (a, b, t) in enumerate(msgs):
        y = -n - 0.5
        ax.annotate("", xy=(b, y), xytext=(a, y), arrowprops=dict(arrowstyle="->", color="#545BFE"))
        ax.text((a + b) / 2, y + 0.1, t, ha="center", fontsize=9)
    ax.set_xlim(-0.5, 4.5)
    ax.set_ylim(-len(msgs) - 1, 1)
    ax.axis("off")
    fig.savefig(os.path.join(HERE, "03-sequence-diagram.png"), dpi=130, bbox_inches="tight")


if __name__ == "__main__":
    render_dot("01-use-case-diagram", USE_CASE)
    render_dot("02-activity-diagram", ACTIVITY)
    render_dot("04-data-flow-diagram", DATA_FLOW)
    sequence()
