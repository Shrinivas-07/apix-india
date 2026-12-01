"""SaaS infrastructure: sliding-window rate limiter, API key management, and Fare Drop Alerts."""

from __future__ import annotations

import hashlib
import json
import secrets
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

RUNTIME_DIR = Path("data/runtime")
ALERTS_FILE = RUNTIME_DIR / "fare_alerts.json"
KEYS_FILE = RUNTIME_DIR / "api_keys.json"

_LOCK = threading.Lock()


class RateLimiter:
    """In-memory sliding-window rate limiter per client IP or API key."""

    def __init__(self, default_limit: int = 120, window_seconds: int = 60):
        self.default_limit = default_limit
        self.window_seconds = window_seconds
        self._hits: Dict[str, List[float]] = {}
        self._lock = threading.Lock()

    def check(self, identifier: str, limit: Optional[int] = None) -> Tuple[bool, int, int]:
        """Returns (allowed, remaining, reset_seconds)."""
        cap = limit or self.default_limit
        now = time.monotonic()
        cutoff = now - self.window_seconds

        with self._lock:
            timestamps = [t for t in self._hits.get(identifier, []) if t > cutoff]
            if len(timestamps) >= cap:
                reset_in = max(1, int(self.window_seconds - (now - timestamps[0])))
                self._hits[identifier] = timestamps
                return False, 0, reset_in

            timestamps.append(now)
            self._hits[identifier] = timestamps
            remaining = max(0, cap - len(timestamps))
            return True, remaining, self.window_seconds


rate_limiter = RateLimiter()


def _read_json(path: Path, default):
    if not path.exists():
        return default
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def _write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


# ── Fare Alerts (B2C Retention Hook) ──────────────────────────────────────────

def list_fare_alerts(route: Optional[str] = None) -> List[Dict]:
    with _LOCK:
        alerts = _read_json(ALERTS_FILE, [])
    if route:
        r_up = route.upper()
        alerts = [a for a in alerts if f"{a['origin']}-{a['destination']}" == r_up]
    return alerts


def create_fare_alert(
    origin: str,
    destination: str,
    target_fare: int,
    contact: str,
    channel: str = "email",
    ai_auto_buy: bool = True,
) -> Dict:
    alert = {
        "id": f"alt_{secrets.token_hex(4)}",
        "origin": origin.upper(),
        "destination": destination.upper(),
        "route": f"{origin.upper()}-{destination.upper()}",
        "target_fare": int(target_fare),
        "contact": contact.strip(),
        "channel": channel,
        "ai_auto_buy": bool(ai_auto_buy),
        "status": "active",
        "created_at": datetime.now().isoformat(),
    }
    with _LOCK:
        alerts = _read_json(ALERTS_FILE, [])
        alerts.insert(0, alert)
        _write_json(ALERTS_FILE, alerts[:200])
    return alert


def delete_fare_alert(alert_id: str) -> bool:
    with _LOCK:
        alerts = _read_json(ALERTS_FILE, [])
        filtered = [a for a in alerts if a.get("id") != alert_id]
        if len(filtered) == len(alerts):
            return False
        _write_json(ALERTS_FILE, filtered)
        return True


# ── Developer API Keys (B2B / Gov SaaS) ───────────────────────────────────────

TIER_QUOTAS = {
    "free": {"rpm": 60, "daily_calls": 1000, "price_inr": 0},
    "pro": {"rpm": 300, "daily_calls": 25000, "price_inr": 2499},
    "enterprise": {"rpm": 2000, "daily_calls": 500000, "price_inr": 14999},
}


def generate_api_key(name: str, org: str = "Individual", tier: str = "free") -> Dict:
    tier_norm = tier if tier in TIER_QUOTAS else "free"
    raw_key = f"apix_{tier_norm[:3]}_{secrets.token_urlsafe(24)}"
    key_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    record = {
        "id": f"key_{secrets.token_hex(4)}",
        "name": name.strip() or "Default Key",
        "organization": org.strip() or "Individual",
        "tier": tier_norm,
        "prefix": raw_key[:14] + "...",
        "key_hash": key_hash,
        "quota": TIER_QUOTAS[tier_norm],
        "calls_today": 0,
        "created_at": datetime.now().isoformat(),
        "active": True,
    }
    with _LOCK:
        keys = _read_json(KEYS_FILE, [])
        keys.insert(0, record)
        _write_json(KEYS_FILE, keys[:100])

    return {**record, "raw_key": raw_key}


def list_api_keys() -> List[Dict]:
    with _LOCK:
        keys = _read_json(KEYS_FILE, [])
    return [{k: v for k, v in item.items() if k != "key_hash"} for item in keys]


def resolve_api_key(raw_key: str) -> Optional[Dict]:
    if not raw_key:
        return None
    key_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    with _LOCK:
        keys = _read_json(KEYS_FILE, [])
        for item in keys:
            if item.get("key_hash") == key_hash and item.get("active", True):
                item["calls_today"] = item.get("calls_today", 0) + 1
                _write_json(KEYS_FILE, keys)
                return item
    return None
