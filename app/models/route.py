from typing import List, Optional
from pydantic import BaseModel


class RouteRequest(BaseModel):
    source: str
    destination: str
    preference: str = "Safest"  # Safest, Fastest, Balanced
    rainfall: Optional[float] = None
    temperature: Optional[float] = None
    traffic_level: Optional[str] = None
    elevation: Optional[float] = None
    slope: Optional[float] = None
    condition: Optional[str] = None
    landslide_prob: Optional[float] = None


class RouteRecommendation(BaseModel):
    road_id: str
    nh_number: str
    road_name: str
    risk_level: str
    risk_score: float
    blocked: bool
    distance_km: float
    estimated_time: str
    reason: str
    waypoints: List[str] = []
