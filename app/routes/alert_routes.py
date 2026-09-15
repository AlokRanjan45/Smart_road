from fastapi import APIRouter, HTTPException
from app.config.database import roads_collection, alerts_collection
from app.ml.predict import predict_risk
from datetime import datetime

router = APIRouter()


@router.get("/")
def get_alerts():

    alerts = list(
        alerts_collection.find({}, {"_id": 0})
    )

    return {
        "count": len(alerts),
        "alerts": alerts
    }


@router.post("/check/{road_id}")
def check_road_alert(road_id: str):

    # Find road
    road = roads_collection.find_one(
        {"road_id": road_id},
        {"_id": 0}
    )

    if not road:
        raise HTTPException(
            status_code=404,
            detail="Road not found"
        )

    # Get risk score
    risk_score = road.get("risk_score", 0)

    # Convert risk score to risk level
    if risk_score < 40:
        risk_level = "LOW"
    elif risk_score < 70:
        risk_level = "MEDIUM"
    else:
        risk_level = "HIGH"

    # Update road risk level
    roads_collection.update_one(
        {"road_id": road_id},
        {
            "$set": {
                "ai_risk_level": risk_level
            }
        }
    )

    # Create alert for HIGH risk or blocked road
    if risk_level == "HIGH" or road.get("blocked", False):

        # Check if an active alert already exists
        existing_alert = alerts_collection.find_one({
            "road_id": road_id,
            "resolved": False
        })

        if existing_alert:
            return {
                "alert_created": False,
                "message": "Active alert already exists for this road",
                "road_id": road_id,
                "risk_level": risk_level,
                "risk_score": risk_score
            }

        # Create new alert
        alert = {
            "road_id": road["road_id"],
            "road_name": road["road_name"],
            "risk_level": risk_level,
            "risk_score": risk_score,
            "message": f"High risk detected on {road['road_name']}",
            "condition": road["condition"],
            "rainfall": road["rainfall"],
            "traffic_level": road["traffic_level"],
            "blocked": road.get("blocked", False),
            "resolved": False,
            "created_at": datetime.now().isoformat()
        }

        alerts_collection.insert_one(alert)

        return {
            "alert_created": True,
            "alert": {
                "road_id": alert["road_id"],
                "road_name": alert["road_name"],
                "risk_level": alert["risk_level"],
                "risk_score": alert["risk_score"],
                "message": alert["message"],
                "condition": alert["condition"],
                "rainfall": alert["rainfall"],
                "traffic_level": alert["traffic_level"],
                "blocked": alert["blocked"],
                "resolved": alert["resolved"],
                "created_at": alert["created_at"]
            }
        }

    return {
        "alert_created": False,
        "road_id": road_id,
        "risk_level": risk_level,
        "risk_score": risk_score,
        "message": "Road is currently safe"
    }