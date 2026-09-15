from pydantic import BaseModel
from typing import Optional


class Vehicle(BaseModel):
    vehicle_id: str
    driver_name: str
    latitude: float
    longitude: float
    destination: str
    cargo: str
    status: str = "MOVING"
    speed: Optional[float] = 0.0