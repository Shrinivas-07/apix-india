"""Shared feature engineering for 10-year DGCA macro demand & quantile fare forecasting."""

from __future__ import annotations

import math
from datetime import date, datetime
from typing import Dict, Optional, Tuple

# Approximate Indian peak travel windows (month, day_start, day_end, label, score_boost)
FESTIVAL_WINDOWS = [
    (1, 1, 6, "New Year Peak", 18.0),
    (1, 13, 16, "Pongal / Makar Sankranti", 10.0),
    (3, 1, 20, "Holi Travel Surge", 14.0),
    (5, 1, 31, "Summer Holiday Peak", 13.0),
    (6, 1, 15, "Summer Return Peak", 9.0),
    (8, 25, 31, "Onam / Rakhi Peak", 9.0),
    (10, 1, 25, "Navratri / Durga Puja", 20.0),
    (10, 26, 31, "Pre-Diwali Surge", 24.0),
    (11, 1, 16, "Diwali & Chhath Peak", 28.0),
    (12, 20, 31, "Christmas & Year-End", 23.0),
]


def festival_signal(dt: date | datetime) -> Tuple[float, Optional[str]]:
    m, d = dt.month, dt.day
    for fm, d1, d2, label, boost in FESTIVAL_WINDOWS:
        if m == fm and d1 <= d <= d2:
            return boost, label
    return 0.0, None


def cyclic_month_features(month: int) -> Tuple[float, float]:
    angle = 2.0 * math.pi * (month - 1) / 12.0
    return math.sin(angle), math.cos(angle)


def cyclic_dow_features(dow: int) -> Tuple[float, float]:
    angle = 2.0 * math.pi * dow / 7.0
    return math.sin(angle), math.cos(angle)
