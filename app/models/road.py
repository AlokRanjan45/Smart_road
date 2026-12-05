from typing import List, Optional
from pydantic import BaseModel


class Location(BaseModel):
    location_id: str
    name: str
    city: str
    state: str
    region: str = "India"
    latitude: float
    longitude: float
    elevation_m: float = 150.0
    slope_deg: float = 4.0
    temperature_c: float = 26.0
    typical_rainfall_mm: float = 25.0


class Road(BaseModel):
    road_id: str
    nh_number: str = "NH-6"
    road_name: str
    highway_corridor: Optional[str] = None
    origin: Optional[str] = None
    destination: Optional[str] = None
    cities: List[str] = []
    distance_km: float = 100.0
    avg_speed_kmh: float = 45.0
    terrain_type: str = "Highway"

    latitude: float
    longitude: float

    elevation_m: float = 150.0
    slope_deg: float = 5.0
    temperature_c: float = 25.0
    rainfall: float = 0.0

    condition: str = "NORMAL"
    traffic_level: str = "LOW"
    landslide_prob: float = 10.0
    risk_score: float = 0.0
    ai_risk_level: str = "LOW"

    blocked: bool = False
    description: Optional[str] = None
