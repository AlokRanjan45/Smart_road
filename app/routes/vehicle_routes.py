from fastapi import APIRouter, HTTPException
from app.models.vehicle import Vehicle
from app.config.database import vehicles_collection, roads_collection

router = APIRouter()


@router.post("/")
def add_vehicle(vehicle: Vehicle):

    # Check if vehicle already exists
    existing_vehicle = vehicles_collection.find_one(
        {"vehicle_id": vehicle.vehicle_id}
    )

    if existing_vehicle:
        raise HTTPException(
            status_code=400,
            detail="Vehicle already exists"
        )

    vehicle_data = vehicle.model_dump()

    vehicles_collection.insert_one(vehicle_data)

    return {
        "message": "Vehicle added successfully",
        "vehicle": vehicle_data
    }


@router.get("/")
def get_vehicles():

    vehicles = list(vehicles_collection.find({}, {"_id": 0}))

    return {
        "count": len(vehicles),
        "vehicles": vehicles
    }


@router.get("/{vehicle_id}")
def get_vehicle(vehicle_id: str):

    vehicle = vehicles_collection.find_one(
        {"vehicle_id": vehicle_id},
        {"_id": 0}
    )

    if not vehicle:
        raise HTTPException(
            status_code=404,
            detail="Vehicle not found"
        )

    return vehicle


@router.put("/{vehicle_id}/location")
def update_location(
    vehicle_id: str,
    latitude: float,
    longitude: float
):

    result = vehicles_collection.update_one(
        {"vehicle_id": vehicle_id},
        {
            "$set": {
                "latitude": latitude,
                "longitude": longitude
            }
        }
    )

    if result.matched_count == 0:
        raise HTTPException(
            status_code=404,
            detail="Vehicle not found"
        )

    vehicle = vehicles_collection.find_one(
        {"vehicle_id": vehicle_id},
        {"_id": 0}
    )

    return {
        "message": "Vehicle location updated",
        "vehicle": vehicle
    }
@router.put("/{vehicle_id}/status")
def update_vehicle_status(
    vehicle_id: str,
    status: str,
    speed: float
):

    result = vehicles_collection.update_one(
        {"vehicle_id": vehicle_id},
        {
            "$set": {
                "status": status,
                "speed": speed
            }
        }
    )

    if result.matched_count == 0:
        raise HTTPException(
            status_code=404,
            detail="Vehicle not found"
        )

    vehicle = vehicles_collection.find_one(
        {"vehicle_id": vehicle_id},
        {"_id": 0}
    )

    return {
        "message": "Vehicle status updated",
        "vehicle": vehicle
    }
@router.get("/{vehicle_id}/monitor")
def monitor_vehicle(vehicle_id: str):

    # Find vehicle
    vehicle = vehicles_collection.find_one(
        {"vehicle_id": vehicle_id},
        {"_id": 0}
    )

    if not vehicle:
        raise HTTPException(
            status_code=404,
            detail="Vehicle not found"
        )

    # Find nearby roads
    roads = list(
        roads_collection.find(
            {},
            {"_id": 0}
        )
    )

    # For MVP, use the first available road
    nearby_road = roads[0] if roads else None

    if not nearby_road:
        return {
            "vehicle": vehicle,
            "road": None,
            "message": "No road information available"
        }

    risk_score = nearby_road.get("risk_score", 0)

    if risk_score < 40:
        risk_level = "LOW"
    elif risk_score < 70:
        risk_level = "MEDIUM"
    else:
        risk_level = "HIGH"

    return {
        "vehicle": vehicle,
        "road": {
            "road_id": nearby_road["road_id"],
            "road_name": nearby_road["road_name"],
            "condition": nearby_road["condition"],
            "risk_score": risk_score,
            "risk_level": risk_level,
            "blocked": nearby_road.get("blocked", False)
        },
        "warning": (
            "HIGH RISK ROAD - Vehicle should avoid this route"
            if risk_level == "HIGH" or nearby_road.get("blocked", False)
            else "Road is currently safe"
        )
    }