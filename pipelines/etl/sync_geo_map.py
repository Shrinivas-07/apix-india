"""Downloads, simplifies (Douglas-Peucker), and enforces consistent GeoJSON winding for d3-geo India maps."""

from __future__ import annotations

import json
import math
import sys
import urllib.request
from pathlib import Path
from typing import Any, List

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipelines.config import GEO_DIR, ROOT_DIR

GEOJSON_URL = "https://raw.githubusercontent.com/geohacker/india/master/state/india_state.geojson"
GEO_OUT_BACKEND = GEO_DIR / "india_states.json"
GEO_OUT_FRONTEND = ROOT_DIR / "frontend" / "src" / "data" / "india_states.json"


def _signed_area(ring: List[List[float]]) -> float:
    """Planar shoelace signed area: > 0 means CCW in (lon, lat), < 0 means CW in (lon, lat)."""
    area = 0.0
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
        area += (x1 * y2) - (x2 * y1)
    return 0.5 * area


def _enforce_winding(ring: List[List[float]], expect_ccw: bool = True) -> List[List[float]]:
    area = _signed_area(ring)
    is_ccw = area > 0
    if is_ccw != expect_ccw:
        return list(reversed(ring))
    return ring


def _perp_distance(pt: List[float], start: List[float], end: List[float]) -> float:
    x0, y0 = pt
    x1, y1 = start
    x2, y2 = end
    dx, dy = x2 - x1, y2 - y1
    if dx == 0 and dy == 0:
        return math.hypot(x0 - x1, y0 - y1)
    t = max(0.0, min(1.0, ((x0 - x1) * dx + (y0 - y1) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x0 - (x1 + t * dx), y0 - (y1 + t * dy))


def _rdp(points: List[List[float]], epsilon: float) -> List[List[float]]:
    if len(points) < 4:
        return points
    max_d = -1.0
    max_i = 0
    start, end = points[0], points[-1]
    for i in range(1, len(points) - 1):
        d = _perp_distance(points[i], start, end)
        if d > max_d:
            max_d = d
            max_i = i
    if max_d > epsilon:
        left = _rdp(points[: max_i + 1], epsilon)
        right = _rdp(points[max_i:], epsilon)
        return left[:-1] + right
    return [start, end]


def _simplify_ring(
    ring: List[List[float]],
    epsilon: float = 0.03,
    precision: int = 3,
    is_hole: bool = False,
) -> List[List[float]]:
    simplified = _rdp(ring, epsilon)
    rounded = [[round(float(x), precision), round(float(y), precision)] for x, y in simplified]
    deduped: List[List[float]] = []
    for p in rounded:
        if not deduped or deduped[-1] != p:
            deduped.append(p)
    if len(deduped) >= 3 and deduped[0] != deduped[-1]:
        deduped.append(deduped[0])
    if len(deduped) < 4 and len(ring) >= 4:
        deduped = [[round(float(x), precision), round(float(y), precision)] for x, y in ring[:4]]
        if deduped[0] != deduped[-1]:
            deduped.append(deduped[0])
    # d3-geo spherical Mercator expects CLOCKWISE exterior rings in (lon, lat) and CCW holes
    return _enforce_winding(deduped, expect_ccw=is_hole)


def _simplify_poly(poly: List[List[List[float]]], epsilon: float = 0.03) -> List[List[List[float]]]:
    return [
        _simplify_ring(ring, epsilon=epsilon, is_hole=(idx > 0))
        for idx, ring in enumerate(poly)
        if len(ring) >= 4
    ]


def _ring_bbox_span(ring: List[List[float]]) -> float:
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return max(max(xs) - min(xs), max(ys) - min(ys))


def sync_india_geojson() -> dict:
    """Fetches state polygons, simplifies rings, fixes winding bugs, and writes compact GeoJSON."""
    req = urllib.request.Request(GEOJSON_URL, headers={"User-Agent": "FareSync-APIx/3.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = json.loads(resp.read().decode("utf-8"))

    clean_features: List[dict] = []
    for feat in raw.get("features", []):
        geom = feat.get("geometry") or {}
        props = feat.get("properties") or {}
        state_name = (
            props.get("NAME_1")
            or props.get("st_nm")
            or props.get("name")
            or "India"
        )
        gtype = geom.get("type")
        coords = geom.get("coordinates", [])

        if gtype == "Polygon":
            simplified = _simplify_poly(coords, epsilon=0.03)
        elif gtype == "MultiPolygon":
            kept = []
            for poly in coords:
                if poly and len(poly[0]) >= 4 and _ring_bbox_span(poly[0]) >= 0.08:
                    sp = _simplify_poly(poly, epsilon=0.03)
                    if sp:
                        kept.append(sp)
            if not kept and coords:
                sp = _simplify_poly(coords[0], epsilon=0.02)
                if sp:
                    kept = [sp]
            simplified = kept
        else:
            simplified = coords

        clean_features.append(
            {
                "type": "Feature",
                "properties": {"state": state_name},
                "geometry": {"type": gtype, "coordinates": simplified},
            }
        )

    optimized = {"type": "FeatureCollection", "features": clean_features}
    GEO_OUT_BACKEND.parent.mkdir(parents=True, exist_ok=True)
    GEO_OUT_FRONTEND.parent.mkdir(parents=True, exist_ok=True)

    payload_str = json.dumps(optimized, separators=(",", ":"))
    GEO_OUT_BACKEND.write_text(payload_str, encoding="utf-8")
    GEO_OUT_FRONTEND.write_text(payload_str, encoding="utf-8")

    kb = round(len(payload_str.encode("utf-8")) / 1024, 1)
    print(f"[GeoJSON ETL] Saved {len(clean_features)} states ({kb} KB simplified & D3-winding-normalized) -> {GEO_OUT_FRONTEND}")
    return {"features": len(clean_features), "size_kb": kb}


if __name__ == "__main__":
    sync_india_geojson()
