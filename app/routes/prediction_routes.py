from typing import Optional
from fastapi import APIRouter
from pydantic import BaseModel
from app.ml.predict import predict_risk
from app.services.weather_service import get_weather

router = APIRouter()


class RiskPredictionRequest(BaseModel):
    rainfall: float = 0.0
    temperature: float = 25.0
    traffic_level: str = "MEDIUM"
    elevation: float = 150.0
    slope: float = 5.0
    condition: str = "NORMAL"
    landslide_prob: Optional[float] = None
    corridor_name: Optional[str] = None


@router.post("/")
def predict_road_risk(data: RiskPredictionRequest):
    prediction = predict_risk(
        rainfall=data.rainfall,
        traffic_level=data.traffic_level,
        condition=data.condition,
        temperature=data.temperature,
        elevation=data.elevation,
        slope=data.slope,
        landslide_prob=data.landslide_prob,
    )

    return {
        "corridor_name": data.corridor_name,
        "risk_level": prediction["risk_level"],
        "risk_score": prediction["risk_score"],
        "inputs": prediction["inputs"],
        "factors_breakdown": prediction["factors_breakdown"],
        "explanation": prediction["explanation"],
        "safety_recommendation": prediction["safety_recommendation"],
        "model_metrics": prediction["model_metrics"],
    }


@router.get("/weather-risk")
def weather_risk(
    latitude: float = 25.5788,
    longitude: float = 91.8933,
    traffic_level: str = "MEDIUM",
    condition: str = "NORMAL",
    elevation: float = 350.0,
    slope: float = 12.0,
    landslide_prob: Optional[float] = None,
):
    weather = get_weather(latitude, longitude)

    if "error" in weather:
        # Provide safe regional baseline if external weather API is unreachable
        weather = {
            "temperature": 24.0,
            "rain": 35.0,
            "precipitation": 35.0,
            "wind_speed": 14.0,
            "fallback": True,
        }

    rainfall = float(weather.get("rain", 0.0) or 0.0)
    temperature = float(weather.get("temperature", 25.0) or 25.0)

    prediction = predict_risk(
        rainfall=rainfall,
        traffic_level=traffic_level,
        condition=condition,
        temperature=temperature,
        elevation=elevation,
        slope=slope,
        landslide_prob=landslide_prob,
    )

    return {
        "location": {
            "latitude": latitude,
            "longitude": longitude,
        },
        "weather": weather,
        "prediction": {
            "risk_level": prediction["risk_level"],
            "risk_score": prediction["risk_score"],
            "factors_breakdown": prediction["factors_breakdown"],
            "explanation": prediction["explanation"],
            "safety_recommendation": prediction["safety_recommendation"],
        },
        "inputs": prediction["inputs"],
    }
