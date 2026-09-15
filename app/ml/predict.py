import joblib

model = joblib.load("app/ml/model.pkl")


def predict_risk(
    rainfall: float,
    traffic_level: str,
    condition: str
):
    traffic_value = {
        "LOW": 10,
        "MEDIUM": 40,
        "HIGH": 70
    }.get(traffic_level.upper(), 10)

    condition_value = {
        "NORMAL": 10,
        "DAMAGED": 35,
        "WATERLOGGED": 65,
        "LANDSLIDE": 90
    }.get(condition.upper(), 10)

    prediction = model.predict([
        [rainfall, traffic_value, condition_value]
    ])

    return prediction[0]