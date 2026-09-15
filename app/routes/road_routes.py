from fastapi import APIRouter, HTTPException
from app.models.road import Road
from app.config.database import roads_collection

router = APIRouter()


@router.post("/")
def add_road(road: Road):

    existing_road = roads_collection.find_one(
        {"road_id": road.road_id}
    )

    if existing_road:
        raise HTTPException(
            status_code=400,
            detail="Road already exists"
        )

    road_data = road.model_dump()

    roads_collection.insert_one(road_data)

    return {
        "message": "Road added successfully",
        "road": {
            "road_id": road_data["road_id"],
            "road_name": road_data["road_name"],
            "latitude": road_data["latitude"],
            "longitude": road_data["longitude"],
            "condition": road_data["condition"],
            "traffic_level": road_data["traffic_level"],
            "rainfall": road_data["rainfall"],
            "risk_score": road_data["risk_score"],
            "blocked": road_data["blocked"],
            "description": road_data["description"]
        }
    }


@router.get("/")
def get_roads():

    roads = list(
        roads_collection.find({}, {"_id": 0})
    )

    return {
        "count": len(roads),
        "roads": roads
    }


@router.get("/{road_id}")
def get_road(road_id: str):

    road = roads_collection.find_one(
        {"road_id": road_id},
        {"_id": 0}
    )

    if not road:
        raise HTTPException(
            status_code=404,
            detail="Road not found"
        )

    return road


@router.put("/{road_id}/condition")
def update_road_condition(
    road_id: str,
    condition: str,
    risk_score: float,
    blocked: bool
):

    if risk_score < 40:
        ai_risk_level = "LOW"
    elif risk_score < 70:
        ai_risk_level = "MEDIUM"
    else:
        ai_risk_level = "HIGH"

    result = roads_collection.update_one(
        {"road_id": road_id},
        {
            "$set": {
                "condition": condition,
                "risk_score": risk_score,
                "blocked": blocked,
                "ai_risk_level": ai_risk_level
            }
        }
    )

    if result.matched_count == 0:
        raise HTTPException(
            status_code=404,
            detail="Road not found"
        )

    road = roads_collection.find_one(
        {"road_id": road_id},
        {"_id": 0}
    )

    return {
        "message": "Road condition updated",
        "road": road
    }