"""Downloads official Survey-of-India state boundaries from DataMeet, simplifies via RDP, and normalizes D3 winding."""

from __future__ import annotations

import io
import json
import math
import sys
import urllib.request
from pathlib import Path
from typing import Any, List

import shapefile

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipelines.config import GEO_DIR, ROOT_DIR

SOI_BASE_URL = "https://raw.githubusercontent.com/datameet/maps/master/Survey-of-India-Index-Maps/Boundaries"
SHP_URL = f"{SOI_BASE_URL}/India-States.shp"
DBF_URL = f"{SOI_BASE_URL}/India-States.dbf"
SHX_URL = f"{SOI_BASE_URL}/India-States.shx"

GEO_OUT_BACKEND = GEO_DIR / "india_states.json"
GEO_OUT_FRONTEND = ROOT_DIR / "frontend" / "src" / "data" / "india_states.json"


def _signed_area(ring: List[List[float]]) -> float:
    area = 0.0
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
        area += (x1 * y2) - (x2 * y1)
    return 0.5 * area


def _enforce_winding(ring: List[List[float]], expect_ccw: bool = False) -> List[List[float]]:
    area = _signed_area(ring)
    if (area > 0) != expect_ccw:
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
    epsilon: float = 0.025,
    precision: int = 3,
    is_hole: bool = False,
) -> List[List[float]]:
    pts = [[float(p[0]), float(p[1])] for p in ring]
    simplified = _rdp(pts, epsilon)
    rounded = [[round(x, precision), round(y, precision)] for x, y in simplified]
    deduped: List[List[float]] = []
    for p in rounded:
        if not deduped or deduped[-1] != p:
            deduped.append(p)
    if len(deduped) >= 3 and deduped[0] != deduped[-1]:
        deduped.append(deduped[0])
    if len(deduped) < 4 and len(pts) >= 4:
        deduped = [[round(x, precision), round(y, precision)] for x, y in pts[:4]]
        if deduped[0] != deduped[-1]:
            deduped.append(deduped[0])
    # d3-geo spherical Mercator expects CLOCKWISE exterior rings in (lon, lat) and CCW holes
    return _enforce_winding(deduped, expect_ccw=is_hole)


def _simplify_poly(poly: Any, epsilon: float = 0.025) -> List[List[List[float]]]:
    return [
        _simplify_ring(list(ring), epsilon=epsilon, is_hole=(idx > 0))
        for idx, ring in enumerate(poly)
        if len(ring) >= 4
    ]


def _ring_bbox_span(ring: Any) -> float:
    xs = [float(p[0]) for p in ring]
    ys = [float(p[1]) for p in ring]
    return max(max(xs) - min(xs), max(ys) - min(ys))


def _download_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "FareSync-APIx/3.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def sync_india_geojson() -> dict:
    """Downloads official Survey-of-India Boundaries (full 37.08°N crown), simplifies, and writes JSON."""
    shp_bytes = _download_bytes(SHP_URL)
    dbf_bytes = _download_bytes(DBF_URL)
    shx_bytes = _download_bytes(SHX_URL)

    sf = shapefile.Reader(
        shp=io.BytesIO(shp_bytes),
        dbf=io.BytesIO(dbf_bytes),
        shx=io.BytesIO(shx_bytes),
    )

    clean_features: List[dict] = []
    max_lat = -90.0

    for idx in range(len(sf)):
        rec = sf.record(idx)
        geom = sf.shape(idx).__geo_interface__
        state_name = str(rec[0]).strip() if len(rec) else "India"
        # Clean official spelling typos in legacy Census DBF
        if state_name == "Arunanchal Pradesh":
            state_name = "Arunachal Pradesh"
        elif state_name == "Dadara & Nagar Havelli":
            state_name = "Dadra & Nagar Haveli"

        gtype = geom.get("type")
        coords = geom.get("coordinates", [])

        if gtype == "Polygon":
            simplified = _simplify_poly(coords, epsilon=0.025)
            for ring in simplified:
                max_lat = max(max_lat, *(p[1] for p in ring))
        elif gtype == "MultiPolygon":
            kept = []
            for poly in coords:
                if poly and len(poly[0]) >= 4 and _ring_bbox_span(poly[0]) >= 0.04:
                    sp = _simplify_poly(poly, epsilon=0.025)
                    if sp:
                        kept.append(sp)
            if not kept and coords:
                sp = _simplify_poly(coords[0], epsilon=0.015)
                if sp:
                    kept = [sp]
            simplified = kept
            for poly in simplified:
                for ring in poly:
                    max_lat = max(max_lat, *(p[1] for p in ring))
        else:
            simplified = coords

        clean_features.append(
            {
                "type": "Feature",
                "properties": {"state": state_name},
                "geometry": {"type": gtype, "coordinates": simplified},
            }
        )

    assert max_lat >= 37.0, f"Unexpected northern India bound {max_lat}; official SOI border must reach ~37.08°N"

    optimized = {"type": "FeatureCollection", "features": clean_features}
    GEO_OUT_BACKEND.parent.mkdir(parents=True, exist_ok=True)
    GEO_OUT_FRONTEND.parent.mkdir(parents=True, exist_ok=True)

    payload_str = json.dumps(optimized, separators=(",", ":"))
    GEO_OUT_BACKEND.write_text(payload_str, encoding="utf-8")
    GEO_OUT_FRONTEND.write_text(payload_str, encoding="utf-8")

    kb = round(len(payload_str.encode("utf-8")) / 1024, 1)
    print(f"[GeoJSON ETL] Saved official Survey-of-India {len(clean_features)} states ({kb} KB, max_lat={max_lat:.2f}°N) -> {GEO_OUT_FRONTEND}")
    return {"features": len(clean_features), "size_kb": kb, "max_lat": max_lat}


if __name__ == "__main__":
    sync_india_geojson()
