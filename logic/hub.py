"""EnvelopeHub: the one object the UI tier talks to. It joins the logic mixins (core, transactions, budget, planning)."""

from __future__ import annotations

from logic.plan import PlanMixin


class EnvelopeHub(PlanMixin):
    """Every business rule lives in the mixins; this class only gives them one name."""
