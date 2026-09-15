from fastapi import APIRouter
from app.config.database import roads_collection
from app.services.geocoding_service import geocode_location
from app.services.route_service import (
    calculate_route_score,
    get_risk_level
)

router = APIRouter()

@router.post("/recommend")
def recommend_route(source: str, destination: str):

    # Convert source city to coordinates
    source_location = geocode_location(source)

    # Convert destination city to coordinates
    destination_location = geocode_location(destination)

    # Check source
    if not source_location:
        return {
            "message": f"Source location '{source}' not found"
        }

    # Check destination
    if not destination_location:
        return {
            "message": f"Destination location '{destination}' not found"
        }

    # Get available roads
    roads = list(
        roads_collection.find(
            {"blocked": False},
            {"_id": 0}
        )
    )

    if not roads:
        return {
            "message": "No safe roads available"
        }

    # Calculate route score
    for road in roads:
        road["route_score"] = calculate_route_score(road)

    # Lowest-risk road
    roads.sort(
        key=lambda road: road["route_score"]
    )

    best_road = roads[0]

    risk_score = best_road.get("risk_score", 0)

    return {
        "source": {
            "name": source,
            "latitude": source_location["latitude"],
            "longitude": source_location["longitude"]
        },

        "destination": {
            "name": destination,
            "latitude": destination_location["latitude"],
            "longitude": destination_location["longitude"]
        },

        "recommended_road": {
            "road_id": best_road["road_id"],
            "road_name": best_road["road_name"],
            "risk_score": risk_score,
            "risk_level": get_risk_level(risk_score),
            "blocked": best_road.get("blocked", False),
            "reason": "Lowest-risk available road"
        }
    }