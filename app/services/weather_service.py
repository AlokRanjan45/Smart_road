import requests

def get_weather(latitude: float, longitude: float):

    url = "https://api.open-meteo.com/v1/forecast"

    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": "temperature_2m,rain,precipitation",
        "hourly": "rain,precipitation_probability",
        "forecast_days": 1
    }

    response = requests.get(url, params=params)

    if response.status_code != 200:
        return {
            "error": "Unable to fetch weather data"
        }

    data = response.json()

    return {
        "temperature": data["current"]["temperature_2m"],
        "rain": data["current"]["rain"],
        "precipitation": data["current"]["precipitation"]
    }