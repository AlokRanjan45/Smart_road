import math
from collections import deque
from typing import Optional
from app.config.database import roads_collection
from app.ml.predict import predict_risk
from app.services.geocoding_service import geocode_location
from app.services.seed_data import ALL_HIGHWAYS, ALL_LOCATIONS

_LOC_BY_CITY = {loc["city"].lower(): loc for loc in ALL_LOCATIONS}
_HW_BY_ID = {hw["road_id"]: hw for hw in ALL_HIGHWAYS}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def format_duration(hours: float) -> str:
    total_mins = max(15, int(round(hours * 60)))
    h = total_mins // 60
    m = total_mins % 60
    return f"{h}h {m:02d}m" if h > 0 else f"{m}m"


def get_risk_level(risk_score: float) -> str:
    if risk_score < 35:
        return "LOW"
    if risk_score < 65:
        return "MEDIUM"
    if risk_score < 85:
        return "HIGH"
    return "CRITICAL"


def resolve_location(query: str) -> Optional[dict]:
    if not query or not query.strip():
        return None
    q = query.strip().lower()

    # Exact city or full hub name match
    for loc in ALL_LOCATIONS:
        if q == loc["city"].lower() or q == loc["name"].lower() or q == loc["location_id"].lower():
            return dict(loc)

    # Alias normalization
    cleaned = (
        q.replace("logistics hub", "")
        .replace("cargo terminal", "")
        .replace("transit hub", "")
        .replace("junction depot", "")
        .replace("depot-01", "")
        .replace("new delhi", "delhi")
        .replace("(", " ")
        .replace(")", " ")
        .strip()
    )

    for loc in ALL_LOCATIONS:
        city_l = loc["city"].lower()
        name_l = loc["name"].lower()
        if city_l in q or city_l in cleaned or q in name_l:
            return dict(loc)

    # Fallback to Nominatim geocoding for arbitrary Indian cities
    try:
        geo = geocode_location(query)
        if geo:
            return {
                "location_id": f"LOC-GEO-{abs(hash(q)) % 10000}",
                "name": query.strip().title(),
                "city": query.strip().title(),
                "state": "India",
                "region": "India",
                "latitude": geo["latitude"],
                "longitude": geo["longitude"],
                "elevation_m": 200.0,
                "slope_deg": 5.0,
                "temperature_c": 27.0,
                "typical_rainfall_mm": 30.0,
            }
    except Exception:
        pass
    return None


def _get_live_highways() -> list[dict]:
    """Merge live DB highway states (blocked/condition/rainfall) with catalog metadata."""
    db_roads = list(roads_collection.find({}, {"_id": 0}))
    db_map = {r.get("road_id"): r for r in db_roads if r.get("road_id")}

    merged = []
    seen_ids = set()
    for hw in ALL_HIGHWAYS:
        item = dict(hw)
        live = db_map.get(hw["road_id"])
        if live:
            for k in ("condition", "traffic_level", "rainfall", "temperature_c", "elevation_m", "slope_deg", "landslide_prob", "blocked", "risk_score", "ai_risk_level"):
                if k in live and live[k] is not None:
                    item[k] = live[k]
        merged.append(item)
        seen_ids.add(hw["road_id"])

    for r in db_roads:
        rid = r.get("road_id")
        if rid and rid not in seen_ids:
            merged.append(r)
    return merged


def _city_coords(city_name: str) -> Optional[list[float]]:
    loc = _LOC_BY_CITY.get(city_name.lower())
    if loc:
        return [loc["latitude"], loc["longitude"]]
    return None


def _evaluate_corridor_ml(
    hw: dict,
    overrides: dict | None = None,
) -> dict:
    ov = overrides or {}
    rainfall = ov["rainfall"] if ov.get("rainfall") is not None else hw.get("rainfall", 30.0)
    temperature = ov["temperature"] if ov.get("temperature") is not None else hw.get("temperature_c", 25.0)
    traffic = ov["traffic_level"] if ov.get("traffic_level") is not None else hw.get("traffic_level", "MEDIUM")
    elevation = ov["elevation"] if ov.get("elevation") is not None else hw.get("elevation_m", 150.0)
    slope = ov["slope"] if ov.get("slope") is not None else hw.get("slope_deg", 5.0)
    condition = ov["condition"] if ov.get("condition") is not None else hw.get("condition", "NORMAL")
    landslide_prob = ov["landslide_prob"] if ov.get("landslide_prob") is not None else hw.get("landslide_prob")

    pred = predict_risk(
        rainfall=float(rainfall),
        traffic_level=str(traffic),
        condition=str(condition),
        temperature=float(temperature),
        elevation=float(elevation),
        slope=float(slope),
        landslide_prob=float(landslide_prob) if landslide_prob is not None else None,
    )
    return pred


def _slice_waypoints(cities: list[str], src_city: str, dst_city: str) -> list[str]:
    lower_cities = [c.lower() for c in cities]
    if src_city.lower() not in lower_cities or dst_city.lower() not in lower_cities:
        return list(cities)
    i1 = lower_cities.index(src_city.lower())
    i2 = lower_cities.index(dst_city.lower())
    if i1 <= i2:
        return cities[i1 : i2 + 1]
    return list(reversed(cities[i2 : i1 + 1]))


def _build_path_coords(waypoints: list[str], src_loc: dict, dst_loc: dict) -> list[list[float]]:
    coords = []
    for wp in waypoints:
        c = _city_coords(wp)
        if c:
            coords.append(c)
    if not coords:
        return [
            [src_loc["latitude"], src_loc["longitude"]],
            [dst_loc["latitude"], dst_loc["longitude"]],
        ]
    # Ensure exact start and end coordinates are included
    src_pt = [src_loc["latitude"], src_loc["longitude"]]
    dst_pt = [dst_loc["latitude"], dst_loc["longitude"]]
    if haversine_km(coords[0][0], coords[0][1], src_pt[0], src_pt[1]) > 5:
        coords.insert(0, src_pt)
    if haversine_km(coords[-1][0], coords[-1][1], dst_pt[0], dst_pt[1]) > 5:
        coords.append(dst_pt)
    return coords


def _find_multi_hop_routes(
    src_city: str,
    dst_city: str,
    highways: list[dict],
    max_hops: int = 3,
) -> list[list[tuple[dict, list[str]]]]:
    """Find up to 3-highway connected NH chains between src_city and dst_city."""
    city_to_hws: dict[str, list[dict]] = {}
    for hw in highways:
        for c in hw.get("cities", []):
            city_to_hws.setdefault(c.lower(), []).append(hw)

    results = []
    queue = deque([(src_city, [], {src_city.lower()}, set())])

    while queue:
        curr_city, path, visited_cities, used_hw_ids = queue.popleft()
        if len(path) >= max_hops:
            continue

        for hw in city_to_hws.get(curr_city.lower(), []):
            if hw["road_id"] in used_hw_ids:
                continue
            cities = hw.get("cities", [])
            for nxt in cities:
                nxt_l = nxt.lower()
                if nxt_l == curr_city.lower():
                    continue
                seg_wps = _slice_waypoints(cities, curr_city, nxt)
                new_path = path + [(hw, seg_wps)]
                if nxt_l == dst_city.lower():
                    results.append(new_path)
                    if len(results) >= 6:
                        return results
                elif nxt_l not in visited_cities and len(new_path) < max_hops:
                    queue.append(
                        (
                            nxt,
                            new_path,
                            visited_cities | {nxt_l},
                            used_hw_ids | {hw["road_id"]},
                        )
                    )
    return results


def calculate_route_score(road: dict, preference: str = "Safest") -> float:
    risk_score = float(road.get("risk_score", 0.0))
    est_hours = float(road.get("estimated_hours", 5.0))
    blocked = bool(road.get("blocked", False))

    pref = (preference or "Safest").strip().lower()
    if blocked:
        return 1000.0 + risk_score

    if pref == "fastest":
        return est_hours * 10.0 + risk_score * 0.25
    if pref == "balanced":
        return risk_score * 0.65 + est_hours * 3.5
    # Safest default
    return risk_score + est_hours * 0.5


def recommend_nh_routes(
    source: str,
    destination: str,
    preference: str = "Safest",
    overrides: dict | None = None,
) -> dict:
    src_loc = resolve_location(source)
    if not src_loc:
        return {"error": f"Source location '{source}' not found"}

    dst_loc = resolve_location(destination)
    if not dst_loc:
        return {"error": f"Destination location '{destination}' not found"}

    src_city = src_loc["city"]
    dst_city = dst_loc["city"]
    if src_city.lower() == dst_city.lower():
        return {"error": "Source and destination cannot be the same location."}

    highways = _get_live_highways()
    direct_air_km = max(
        10.0,
        haversine_km(
            src_loc["latitude"], src_loc["longitude"],
            dst_loc["latitude"], dst_loc["longitude"],
        ),
    )

    candidates = []

    # 1. Direct NH Matches
    for hw in highways:
        cities_l = [c.lower() for c in hw.get("cities", [])]
        if src_city.lower() in cities_l and dst_city.lower() in cities_l:
            wps = _slice_waypoints(hw["cities"], src_city, dst_city)
            coords = _build_path_coords(wps, src_loc, dst_loc)
            # Calculate polyline distance
            seg_km = sum(
                haversine_km(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])
                for i in range(len(coords) - 1)
            )
            road_km = round(max(seg_km * 1.18, direct_air_km * 1.15), 1)
            if len(wps) == len(hw.get("cities", [])):
                road_km = float(hw.get("distance_km", road_km))

            avg_speed = float(hw.get("avg_speed_kmh", 45.0))
            est_hours = road_km / max(15.0, avg_speed)
            pred = _evaluate_corridor_ml(hw, overrides)

            candidates.append(
                {
                    "road_id": hw["road_id"],
                    "nh_number": hw["nh_number"],
                    "road_name": hw["road_name"],
                    "highway_corridor": " → ".join(wps),
                    "distance_km": round(road_km, 1),
                    "estimated_hours": round(est_hours, 2),
                    "estimated_time": format_duration(est_hours),
                    "terrain_type": hw.get("terrain_type", "National Highway"),
                    "risk_score": pred["risk_score"],
                    "risk_level": pred["risk_level"],
                    "blocked": bool(hw.get("blocked", False)),
                    "inputs": pred["inputs"],
                    "factors_breakdown": pred["factors_breakdown"],
                    "explanation": pred["explanation"],
                    "safety_recommendation": pred["safety_recommendation"],
                    "waypoints": wps,
                    "path_coordinates": coords,
                    "match_type": "direct_nh",
                }
            )

    # 2. Multi-Hop Connected NH Corridors (if fewer than 2 direct candidates)
    if len(candidates) < 2:
        hop_chains = _find_multi_hop_routes(src_city, dst_city, highways, max_hops=3)
        seen_signatures = {c["nh_number"] + ":" + c["highway_corridor"] for c in candidates}

        for chain in hop_chains:
            nh_nums = []
            for hw, _ in chain:
                if not nh_nums or nh_nums[-1] != hw["nh_number"]:
                    nh_nums.append(hw["nh_number"])
            nh_label = " + ".join(nh_nums)

            combined_wps = []
            for _, seg_wps in chain:
                for w in seg_wps:
                    if not combined_wps or combined_wps[-1].lower() != w.lower():
                        combined_wps.append(w)

            sig = nh_label + ":" + " → ".join(combined_wps)
            if sig in seen_signatures:
                continue
            seen_signatures.add(sig)

            coords = _build_path_coords(combined_wps, src_loc, dst_loc)
            seg_km = sum(
                haversine_km(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])
                for i in range(len(coords) - 1)
            )
            road_km = round(max(seg_km * 1.18, direct_air_km * 1.18), 1)
            avg_speed = sum(float(hw.get("avg_speed_kmh", 48.0)) for hw, _ in chain) / len(chain)
            est_hours = road_km / max(15.0, avg_speed)

            # Worst-case ML evaluation across segments in the chain
            seg_preds = [_evaluate_corridor_ml(hw, overrides) for hw, _ in chain]
            worst_idx = max(range(len(seg_preds)), key=lambda i: seg_preds[i]["risk_score"])
            worst_pred = seg_preds[worst_idx]
            any_blocked = any(bool(hw.get("blocked", False)) for hw, _ in chain)

            candidates.append(
                {
                    "road_id": "+".join(hw["road_id"] for hw, _ in chain),
                    "nh_number": nh_label,
                    "road_name": f"{nh_label} Multi-Corridor Highway ({src_city} - {dst_city})",
                    "highway_corridor": " → ".join(combined_wps),
                    "distance_km": road_km,
                    "estimated_hours": round(est_hours, 2),
                    "estimated_time": format_duration(est_hours),
                    "terrain_type": chain[worst_idx][0].get("terrain_type", "Multi-NH Corridor"),
                    "risk_score": worst_pred["risk_score"],
                    "risk_level": worst_pred["risk_level"],
                    "blocked": any_blocked,
                    "inputs": worst_pred["inputs"],
                    "factors_breakdown": worst_pred["factors_breakdown"],
                    "explanation": worst_pred["explanation"],
                    "safety_recommendation": worst_pred["safety_recommendation"],
                    "waypoints": combined_wps,
                    "path_coordinates": coords,
                    "match_type": "multi_hop_nh",
                }
            )

    # 3. Geographic Fallback if neither city matched the NH graph
    if not candidates:
        mid_lat = (src_loc["latitude"] + dst_loc["latitude"]) / 2.0
        mid_lng = (src_loc["longitude"] + dst_loc["longitude"]) / 2.0
        nearest = min(
            highways,
            key=lambda hw: haversine_km(mid_lat, mid_lng, hw["latitude"], hw["longitude"]),
        )
        road_km = round(direct_air_km * 1.24, 1)
        est_hours = road_km / max(20.0, float(nearest.get("avg_speed_kmh", 50.0)))
        pred = _evaluate_corridor_ml(nearest, overrides)
        candidates.append(
            {
                "road_id": nearest["road_id"],
                "nh_number": nearest["nh_number"],
                "road_name": f"{nearest['nh_number']} Regional Connector ({src_city} - {dst_city})",
                "highway_corridor": f"{src_city} → {dst_city} (via {nearest['nh_number']})",
                "distance_km": road_km,
                "estimated_hours": round(est_hours, 2),
                "estimated_time": format_duration(est_hours),
                "terrain_type": nearest.get("terrain_type", "National Highway"),
                "risk_score": pred["risk_score"],
                "risk_level": pred["risk_level"],
                "blocked": bool(nearest.get("blocked", False)),
                "inputs": pred["inputs"],
                "factors_breakdown": pred["factors_breakdown"],
                "explanation": pred["explanation"],
                "safety_recommendation": pred["safety_recommendation"],
                "waypoints": [src_city, dst_city],
                "path_coordinates": [
                    [src_loc["latitude"], src_loc["longitude"]],
                    [dst_loc["latitude"], dst_loc["longitude"]],
                ],
                "match_type": "regional_connector",
            }
        )

    for c in candidates:
        c["route_score"] = round(calculate_route_score(c, preference), 2)

    candidates.sort(key=lambda c: c["route_score"])
    best = dict(candidates[0])
    if best["blocked"]:
        best["reason"] = f"Only available corridor ({best['nh_number']}); WARNING: blockage reported."
    else:
        best["reason"] = (
            f"Recommended {best['nh_number']} ({preference} mode) — "
            f"{best['risk_level']} risk ({best['risk_score']}%), {best['distance_km']} km, ETA {best['estimated_time']}."
        )

    alternates = []
    for alt in candidates[1:4]:
        alt_copy = dict(alt)
        alt_copy["reason"] = (
            f"Blocked hazard on {alt_copy['nh_number']}"
            if alt_copy["blocked"]
            else f"Alternate {alt_copy['nh_number']} — {alt_copy['risk_level']} risk ({alt_copy['risk_score']}%)"
        )
        alternates.append(alt_copy)

    return {
        "source": {
            "name": src_loc["name"],
            "city": src_city,
            "state": src_loc.get("state", ""),
            "latitude": src_loc["latitude"],
            "longitude": src_loc["longitude"],
        },
        "destination": {
            "name": dst_loc["name"],
            "city": dst_city,
            "state": dst_loc.get("state", ""),
            "latitude": dst_loc["latitude"],
            "longitude": dst_loc["longitude"],
        },
        "preference_used": preference,
        "recommended_road": best,
        "alternate_routes": alternates,
    }
