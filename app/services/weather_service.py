import requests


def get_weather(latitude: float, longitude: float):

    url = "https://api.open-meteo.com/v1/forecast"

    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": "temperature_2m,rain,precipitation,wind_speed_10m",
        "hourly": "rain,precipitation_probability",
        "forecast_days": 1
    }

    try:
        response = requests.get(
            url,
            params=params,
            timeout=10
        )

        if response.status_code != 200:
            return {
                "error": "Unable to fetch weather data"
            }

        data = response.json()

        return {
            "temperature": data["current"]["temperature_2m"],
            "rain": data["current"]["rain"],
            "precipitation": data["current"]["precipitation"],
            "wind_speed": data["current"]["wind_speed_10m"]
        }

    except requests.RequestException as e:

        return {
            "error": f"Weather API error: {str(e)}"
        }