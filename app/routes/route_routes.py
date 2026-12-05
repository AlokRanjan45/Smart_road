from typing import Optional
from fastapi import APIRouter, Body, HTTPException
from app.config.database import locations_collection
from app.models.route import RouteRequest
from app.services.route_service import _get_live_highways, recommend_nh_routes
from app.services.seed_data import ALL_LOCATIONS

router = APIRouter()


@router.get("/locations")
def list_locations():
    locs = list(locations_collection.find({}, {"_id": 0}))
    if not locs:
        locs = ALL_LOCATIONS
    return {
        "count": len(locs),
        "locations": locs,
    }


@router.get("/highways")
def list_highways():
    highways = _get_live_highways()
    return {
        "count": len(highways),
        "highways": highways,
    }


@router.post("/recommend")
def recommend_route(
    source: Optional[str] = None,
    destination: Optional[str] = None,
    preference: str = "Safest",
    rainfall: Optional[float] = None,
    temperature: Optional[float] = None,
    traffic_level: Optional[str] = None,
    elevation: Optional[float] = None,
    slope: Optional[float] = None,
    condition: Optional[str] = None,
    landslide_prob: Optional[float] = None,
    body: Optional[RouteRequest] = Body(default=None),
):
    src = (body.source if body else None) or source
    dst = (body.destination if body else None) or destination
    pref = (body.preference if body else None) or preference

    if not src or not dst:
        raise HTTPException(
            status_code=400,
            detail="Both source and destination are required.",
        )

    overrides = {
        "rainfall": body.rainfall if (body and body.rainfall is not None) else rainfall,
        "temperature": body.temperature if (body and body.temperature is not None) else temperature,
        "traffic_level": body.traffic_level if (body and body.traffic_level is not None) else traffic_level,
        "elevation": body.elevation if (body and body.elevation is not None) else elevation,
        "slope": body.slope if (body and body.slope is not None) else slope,
        "condition": body.condition if (body and body.condition is not None) else condition,
        "landslide_prob": body.landslide_prob if (body and body.landslide_prob is not None) else landslide_prob,
    }

    result = recommend_nh_routes(
        source=src,
        destination=dst,
        preference=pref,
        overrides=overrides,
    )

    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])

    return result
