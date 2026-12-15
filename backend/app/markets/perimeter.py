"""Where a market's edges are, and whether a phone is inside them.

Used for stall registration: an agent may only register a stall from inside the market, so there is evidence
the vendor is really there. The edges are walked on site, never guessed: an admin walks around the edge of the
market with the dashboard's "Measure" page open on their phone, which drops a GPS point every few metres (and
wherever they tap, at corners and gates). Each walk is a piece of the market's shape (MarketOutline): walk
another loop to add a part that was missed, delete a piece that's wrong. No market has a fixed size or shape,
so it can be improved on every visit. Until a market has been walked, new stalls are still saved, but marked
"unchecked" for an admin to review.

Phone GPS in a crowded, roofed market is often tens of metres out, and cheap phones jump around. So a walk is
cleaned before it's kept (vague readings and impossible jumps dropped, the line simplified), and a check allows for
the accuracy the phone itself reports plus the market's own edge slack. A stall registered from outside the edges,
or with a reading too vague to tell, isn't refused (an agent shouldn't be stuck at a stall): it's saved for an admin
to review, and the Hub can't confirm it.
"""

import math

from fastapi import HTTPException, status

from app.markets.models import Market

INSIDE = "inside"
UNCHECKED = "unchecked"
OUTSIDE = "outside"
VAGUE = "vague"
# Registered from outside the edges, or with GPS too rough to tell: saved, but only an admin can confirm it.
NEEDS_ADMIN = {OUTSIDE, VAGUE}

# A reading less sure than this can't tell inside from outside: the agent is asked to move somewhere more open.
MAX_ACCURACY_M = 100
# Extra slack at the edge, on top of the phone's own accuracy (stalls spill onto the road at a market's edge).
# The default: each market has its own (Market.edge_margin_m), set on the admin Walk page.
EDGE_MARGIN_M = 15

# Walking: each point kept must be at least this sure...
WALK_MAX_ACCURACY_M = 30
# ...and reachable on foot from the one before (faster than this is the GPS jumping, not the person walking).
WALK_MAX_SPEED_MS = 4
# Points closer than this to the last one kept add nothing.
WALK_MIN_STEP_M = 3
# Simplifying the line: a point this close to the straight line between its neighbours is dropped.
WALK_SIMPLIFY_M = 3
WALK_MAX_POINTS = 400
# Sanity limits on one piece: smaller is a mis-tap or standing still; larger isn't one market.
MIN_AREA_M2 = 300
MAX_REACH_M = 5000

_EARTH_M = 6_371_000

Point = tuple[float, float]  # (latitude, longitude)


def _xy(p: Point, origin: Point) -> tuple[float, float]:
    """`p` in metres east/north of `origin` (flat-earth: accurate to well under a metre across a market)."""
    lat0 = math.radians(origin[0])
    return (
        math.radians(p[1] - origin[1]) * math.cos(lat0) * _EARTH_M,
        math.radians(p[0] - origin[0]) * _EARTH_M,
    )


def _from_xy(x: float, y: float, origin: Point) -> Point:
    lat0 = math.radians(origin[0])
    return (origin[0] + math.degrees(y / _EARTH_M), origin[1] + math.degrees(x / (_EARTH_M * math.cos(lat0))))


def metres(a: Point, b: Point) -> float:
    x, y = _xy(b, a)
    return math.hypot(x, y)


def _inside_polygon(p: Point, outline: list[Point]) -> bool:
    """Ray casting: count how many edges a line going east from `p` crosses."""
    pts = [_xy(q, p) for q in outline]
    inside = False
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        if (y1 > 0) != (y2 > 0) and 0 < x1 + (0 - y1) * (x2 - x1) / (y2 - y1):
            inside = not inside
    return inside


def _metres_to_outline(p: Point, outline: list[Point]) -> float:
    """Distance from `p` to the nearest edge of the outline."""
    pts = [_xy(q, p) for q in outline]
    best = math.inf
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        dx, dy = x2 - x1, y2 - y1
        length2 = dx * dx + dy * dy
        t = 0.0 if length2 == 0 else max(0.0, min(1.0, -(x1 * dx + y1 * dy) / length2))
        best = min(best, math.hypot(x1 + t * dx, y1 + t * dy))
    return best


def _points(piece: list[dict]) -> list[Point]:
    return [(p["latitude"], p["longitude"]) for p in piece]


def check(
    market: Market, pieces: list[list[dict]], *, latitude: float, longitude: float, accuracy_m: float
) -> tuple[str, float | None]:
    """Where a spot is against the market's walked pieces: (INSIDE, None), (UNCHECKED, None) when the market hasn't
    been walked, (VAGUE, None) when the phone's reading is too rough to tell, or (OUTSIDE, metres outside). Allows for
    the phone's own accuracy and the market's own edge slack (Market.edge_margin_m)."""
    if accuracy_m > MAX_ACCURACY_M:
        return VAGUE, None
    outlines = [pts for pts in (_points(p) for p in pieces) if len(pts) >= 3]
    if not outlines:
        return UNCHECKED, None
    here = (latitude, longitude)
    if any(_inside_polygon(here, o) for o in outlines):
        return INSIDE, None
    outside_by = min(_metres_to_outline(here, o) for o in outlines) - (accuracy_m + margin(market))
    return (INSIDE, None) if outside_by <= 0 else (OUTSIDE, outside_by)


def margin(market: Market | None) -> float:
    """The market's edge slack in metres (EDGE_MARGIN_M when it hasn't been set)."""
    m = getattr(market, "edge_margin_m", None)
    return EDGE_MARGIN_M if m is None else m


def _simplify(xy: list[tuple[float, float]], tolerance: float) -> list[int]:
    """Douglas-Peucker: the indexes of the points to keep so the line stays within `tolerance` metres."""
    if len(xy) < 3:
        return list(range(len(xy)))
    keep = {0, len(xy) - 1}
    stack = [(0, len(xy) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = xy[a], xy[b]
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        far, far_i = 0.0, None
        for i in range(a + 1, b):
            x, y = xy[i]
            d = math.hypot(x - x1, y - y1) if length == 0 else abs(dy * (x - x1) - dx * (y - y1)) / length
            if d > far:
                far, far_i = d, i
        if far_i is not None and far > tolerance:
            keep.add(far_i)
            stack += [(a, far_i), (far_i, b)]
    return sorted(keep)


def _area_and_centre(xy: list[tuple[float, float]]) -> tuple[float, tuple[float, float]]:
    """Shoelace: the loop's area (m²) and its centre, in the same metres."""
    a = cx = cy = 0.0
    for (x1, y1), (x2, y2) in zip(xy, xy[1:] + xy[:1]):
        cross = x1 * y2 - x2 * y1
        a += cross
        cx += (x1 + x2) * cross
        cy += (y1 + y2) * cross
    a /= 2
    if abs(a) < 1e-9:
        return 0.0, (sum(x for x, _ in xy) / len(xy), sum(y for _, y in xy) / len(xy))
    return abs(a), (cx / (6 * a), cy / (6 * a))


def clean_walk(raw: list[dict]) -> dict:
    """One walk around (part of) the market, as the phone recorded it: [{"latitude", "longitude", "accuracy_m",
    "at" (ms, optional)}, ...] in walking order. Drops vague readings and impossible jumps, then simplifies the line.
    Returns {"points", "area_m2", "centre"} to keep, or refuses (422) a walk that doesn't make a usable shape."""
    kept: list[dict] = []
    for p in raw:
        if p["accuracy_m"] > WALK_MAX_ACCURACY_M:
            continue
        if kept:
            prev = kept[-1]
            d = metres((prev["latitude"], prev["longitude"]), (p["latitude"], p["longitude"]))
            if d < WALK_MIN_STEP_M:
                continue
            if p.get("at") and prev.get("at") and p["at"] > prev["at"]:
                if d / ((p["at"] - prev["at"]) / 1000) > WALK_MAX_SPEED_MS:
                    continue  # the GPS jumped: nobody walks that fast
        kept.append(p)
    if len(kept) < 3:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "Too few good GPS points to make a shape. Walk the whole way round, somewhere the phone can see the sky, "
            "and try again.",
        )

    origin = (kept[0]["latitude"], kept[0]["longitude"])
    xy = [_xy((p["latitude"], p["longitude"]), origin) for p in kept]
    tolerance = WALK_SIMPLIFY_M
    idx = _simplify(xy, tolerance)
    while len(idx) > WALK_MAX_POINTS:
        tolerance *= 1.5
        idx = _simplify(xy, tolerance)
    xy = [xy[i] for i in idx]
    if len(xy) < 3:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That walk is a straight line, not a loop. Walk round the edge.")

    area, (cx, cy) = _area_and_centre(xy)
    if area < MIN_AREA_M2:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"That walk only encloses about {round(area)} m². Walk all the way round the edge, back to where you started.",
        )
    reach = max(math.hypot(x - cx, y - cy) for x, y in xy)
    if reach > MAX_REACH_M:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"That walk reaches {round(reach / 1000, 1)} km from its middle, which is too far for one market.",
        )
    return {
        "points": [{"latitude": lat, "longitude": lng} for lat, lng in (_from_xy(x, y, origin) for x, y in xy)],
        "area_m2": round(area, 1),
        "centre": _from_xy(cx, cy, origin),
    }


def centre_of(pieces: list[dict]) -> Point | None:
    """The middle of all the pieces together (weighted by area): the market's point on the map.
    Each piece is {"points", "area_m2"}."""
    total = sum(p["area_m2"] for p in pieces)
    if not pieces or total <= 0:
        return None
    origin = (pieces[0]["points"][0]["latitude"], pieces[0]["points"][0]["longitude"])
    x = y = 0.0
    for p in pieces:
        _area, (cx, cy) = _area_and_centre([_xy(q, origin) for q in _points(p["points"])])
        x += cx * p["area_m2"]
        y += cy * p["area_m2"]
    return _from_xy(x / total, y / total, origin)


# A stall included from the suggestions adds a round piece about this wide around where it was registered
# (or wider, if the phone was less sure than that).
STALL_PIECE_RADIUS_M = 20


def outside_by(pieces: list[list[dict]], latitude: float, longitude: float) -> float:
    """How far a spot is outside every piece, in metres (0 when inside one; infinity when there are no pieces)."""
    outlines = [pts for pts in (_points(p) for p in pieces) if len(pts) >= 3]
    here = (latitude, longitude)
    if not outlines:
        return math.inf
    if any(_inside_polygon(here, o) for o in outlines):
        return 0.0
    return min(_metres_to_outline(here, o) for o in outlines)


def round_piece(latitude: float, longitude: float, radius_m: float, sides: int = 16) -> dict:
    """A small round piece around a spot: {"points", "area_m2"}, like a cleaned walk."""
    centre = (latitude, longitude)
    pts = [
        _from_xy(radius_m * math.cos(2 * math.pi * i / sides), radius_m * math.sin(2 * math.pi * i / sides), centre)
        for i in range(sides)
    ]
    area, _ = _area_and_centre([_xy(p, centre) for p in pts])
    return {"points": [{"latitude": a, "longitude": b} for a, b in pts], "area_m2": round(area, 1)}
