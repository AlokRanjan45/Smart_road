from fastapi import APIRouter
from pydantic import BaseModel

from app.ml.predict import predict_risk


router = APIRouter()


class RiskPredictionRequest(BaseModel):
    rainfall: float
    traffic_level: str
    condition: str


@router.post("/")
def predict_road_risk(data: RiskPredictionRequest):

    risk_level = predict_risk(
        data.rainfall,
        data.traffic_level,
        data.condition
    )

    return {
        "risk_level": risk_level,
        "rainfall": data.rainfall,
        "traffic_level": data.traffic_level,
        "condition": data.condition
    }