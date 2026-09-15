from pydantic import BaseModel
from typing import Optional


class Road(BaseModel):
    road_id: str
    road_name: str

    latitude: float
    longitude: float

    condition: str = "NORMAL"
    traffic_level: str = "LOW"

    rainfall: float = 0.0
    risk_score: float = 0.0

    blocked: bool = False
    description: Optional[str] = None