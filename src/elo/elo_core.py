#!/usr/bin/env python3
"""
Pure Elo v3 building blocks with explicit parameters (no global state).

``beyblade_elo.py`` (production) and ``elo_tune.py`` (parameter search) both call these
functions, so the formulas exist exactly once and cannot drift apart. The production
module keeps the parameter values (K_MAX, MARGIN_A, ...) and hands them in via
``EloParams``; the browser calculator (docs/elo-calculator.js) mirrors the same
formulas and is checked against this module by tests/test_elo_calculator_js.py.
"""

import math
from typing import NamedTuple, Optional, Tuple


class EloParams(NamedTuple):
    """Tunable parameters of Elo v3."""
    k_max: float
    k_min: float
    k_tau: float
    form_alpha: float
    form_win: float
    margin_a: float
    margin_b: float


def ema_alpha(form_win: float) -> float:
    """Smoothing factor of an exponential moving average with an equivalent window size."""
    return 2.0 / (form_win + 1)


def dynamic_k(matches: int, p: EloParams) -> float:
    """K_base(N) = K_MIN + (K_MAX - K_MIN) * exp(-N / K_TAU)."""
    return p.k_min + (p.k_max - p.k_min) * math.exp(-matches / p.k_tau)


def k_effective(k_base: float, form_ema: Optional[float], p: EloParams) -> float:
    """K_eff = K_base * (1 + FORM_ALPHA * |form_ema|); K_base if there is no form history yet."""
    if form_ema is None:
        return k_base
    return k_base * (1 + p.form_alpha * abs(form_ema))


def expected_score(r_a: float, r_b: float) -> float:
    """Expected score of A against B (logistic, 400-point scale)."""
    return 1.0 / (1.0 + 10.0 ** ((r_b - r_a) / 400.0))


def score_with_margin(sa: int, sb: int, target: int, p: EloParams) -> Tuple[float, float]:
    """Actual scores with the tanh margin model: S_winner = 1 + A * tanh(B * (m - T) / T)."""
    if sa == sb:
        return 0.5, 0.5
    if sa > sb:
        s_winner = 1 + p.margin_a * math.tanh(p.margin_b * ((sa - sb) - target) / target)
        return s_winner, 1.0 - s_winner
    s_winner = 1 + p.margin_a * math.tanh(p.margin_b * ((sb - sa) - target) / target)
    return 1.0 - s_winner, s_winner


def ema_update(prev: Optional[float], delta: float, alpha: float) -> float:
    """One step of the form EMA of (S_i - E_i); the first value is alpha * delta."""
    if prev is None:
        return alpha * delta
    return alpha * delta + (1 - alpha) * prev


def rating_step(r_a: float, r_b: float, n_a: int, n_b: int, form_a: Optional[float], form_b: Optional[float],
                s_a: float, s_b: float, p: EloParams) -> dict:
    """One Elo update for a pair of beys.

    Returns the pre-match values needed for history logging plus the new ratings and form EMAs.
    """
    e_a = expected_score(r_a, r_b)
    e_b = expected_score(r_b, r_a)
    kb_a = dynamic_k(n_a, p)
    kb_b = dynamic_k(n_b, p)
    k_a = k_effective(kb_a, form_a, p)
    k_b = k_effective(kb_b, form_b, p)
    alpha = ema_alpha(p.form_win)
    return {
        "e_a": e_a, "e_b": e_b,
        "kb_a": kb_a, "kb_b": kb_b, "k_a": k_a, "k_b": k_b,
        "new_a": r_a + k_a * (s_a - e_a), "new_b": r_b + k_b * (s_b - e_b),
        "form_a": ema_update(form_a, s_a - e_a, alpha), "form_b": ema_update(form_b, s_b - e_b, alpha),
    }
