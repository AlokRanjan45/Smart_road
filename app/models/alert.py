from pydantic import BaseModel
from typing import Optional


class Alert(BaseModel):
    alert_id: str
    road_id: str
    alert_type: str
    severity: str
    message: str
    resolved: bool = False
    description: Optional[str] = None