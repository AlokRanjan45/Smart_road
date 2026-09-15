from pydantic import BaseModel
from typing import List


class RouteRequest(BaseModel):
    source: str
    destination: str


class RouteRecommendation(BaseModel):
    road_id: str
    road_name: str
    risk_level: str
    blocked: bool
    reason: str