"""Helpers for the ``Tier`` column of matches.csv."""

from typing import Optional, Union


def parse_tier(value: Optional[str]) -> Optional[Union[int, str]]:
    """Parse a Tier cell.

    Regular season tiers are numeric (``"1"`` -> 1). Challenge League rows use
    a group letter (``"A"``-``"D"``) or ``"final"``; those stay strings so
    loaders do not crash. Empty values give ``None``.
    """
    text = str(value if value is not None else "").strip()
    if not text:
        return None
    return int(text) if text.isdigit() else text
