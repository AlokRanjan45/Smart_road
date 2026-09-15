from fastapi import APIRouter


from app.config.database import (
    roads_collection,
    vehicles_collection,
    alerts_collection
)
from app.services.weather_service import get_weather

router = APIRouter()


@router.get("/")
def get_dashboard():

    # Get all roads
    roads = list(
        roads_collection.find(
            {},
            {"_id": 0}
        )
    )

    # Get all vehicles
    vehicles = list(
        vehicles_collection.find(
            {},
            {"_id": 0}
        )
    )

    # Get all alerts
    alerts = list(
        alerts_collection.find(
            {},
            {"_id": 0}
        )
    )

    # High-risk roads
    high_risk_roads = [
        road for road in roads
        if road.get("ai_risk_level") == "HIGH"
    ]

    # Blocked roads
    blocked_roads = [
        road for road in roads
        if road.get("blocked", False)
    ]

    # Weather information
    weather = None

    if roads:
        first_road = roads[0]

        weather = get_weather(
            first_road["latitude"],
            first_road["longitude"]
        )

    return {
        "summary": {
            "total_roads": len(roads),
            "high_risk_roads": len(high_risk_roads),
            "blocked_roads": len(blocked_roads),
            "total_vehicles": len(vehicles),
            "total_alerts": len(alerts)
        },

        "weather": weather,

        "roads": roads,

        "vehicles": vehicles,

        "alerts": alerts
    }