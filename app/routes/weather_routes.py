from fastapi import APIRouter
from app.services.weather_service import get_weather

router = APIRouter()


@router.get("/")
def weather(
    latitude: float,
    longitude: float
):

    weather_data = get_weather(
        latitude,
        longitude
    )

    return {
        "latitude": latitude,
        "longitude": longitude,
        "weather": weather_data
    }