import os
import random
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import accuracy_score, mean_absolute_error
from sklearn.model_selection import train_test_split

FEATURE_NAMES = [
    "rainfall",
    "temperature",
    "traffic_value",
    "elevation",
    "slope",
    "condition_value",
]

TRAFFIC_MAP = {
    "LOW": 15.0,
    "MEDIUM": 45.0,
    "HIGH": 75.0,
    "GRIDLOCK": 95.0,
}

CONDITION_MAP = {
    "NORMAL": 10.0,
    "GOOD": 8.0,
    "DAMAGED": 42.0,
    "UNDER_CONSTRUCTION": 38.0,
    "WATERLOGGED": 68.0,
    "LANDSLIDE": 92.0,
}


def compute_physical_risk_score(
    rainfall: float,
    temperature: float,
    traffic_value: float,
    elevation: float,
    slope: float,
    condition_value: float,
) -> float:
    # 1. Rainfall saturation risk (0..30)
    rain_component = min(30.0, (max(0.0, rainfall) / 260.0) * 30.0)

    # 2. Temperature anomaly risk (0..14): freezing ice (<4C) or extreme heat (>38C)
    if temperature <= 0:
        temp_component = min(14.0, 8.0 + abs(temperature) * 0.45)
    elif temperature < 6:
        temp_component = (6.0 - temperature) * 1.2
    elif temperature > 36:
        temp_component = min(12.0, (temperature - 36.0) * 0.85)
    else:
        temp_component = 0.5

    # 3. Traffic density risk (0..14)
    traffic_component = (max(0.0, min(100.0, traffic_value)) / 100.0) * 14.0

    # 4. Terrain elevation risk (0..12)
    elevation_component = min(12.0, (max(0.0, elevation) / 3500.0) * 12.0)

    # 5. Slope gradient + rainfall synergy (0..22)
    slope_base = min(14.0, (max(0.0, slope) / 45.0) * 14.0)
    rain_slope_synergy = min(8.0, ((rainfall / 220.0) * (slope / 35.0)) * 8.0)
    slope_component = slope_base + rain_slope_synergy

    # 6. Landslide probability / Road condition (0..28)
    condition_component = (max(0.0, min(100.0, condition_value)) / 100.0) * 28.0

    raw = (
        rain_component
        + temp_component
        + traffic_component
        + elevation_component
        + slope_component
        + condition_component
    )

    return float(max(3.0, min(100.0, raw)))


def score_to_level(score: float) -> str:
    if score < 35.0:
        return "LOW"
    if score < 65.0:
        return "MEDIUM"
    if score < 85.0:
        return "HIGH"
    return "CRITICAL"


def generate_dataset(n_samples: int = 8000, seed: int = 42) -> pd.DataFrame:
    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)
    rows = []

    topographies = [
        # (elev_range, slope_range, rain_range, temp_range)
        ((10, 250), (0, 6), (0, 140), (16, 46)),         # Gangetic / Deccan Plains
        ((250, 900), (6, 18), (20, 240), (14, 38)),       # Foothills / Plateau Ghats
        ((900, 2200), (16, 36), (60, 300), (6, 28)),      # Northeast Monsoon Hills (NH-6, NH-10)
        ((2000, 4000), (22, 45), (10, 200), (-12, 18)),   # Himalayan Alpine Passes
    ]

    for _ in range(n_samples):
        elev_r, slope_r, rain_r, temp_r = rng.choice(topographies)
        elevation = rng.uniform(*elev_r)
        slope = rng.uniform(*slope_r)
        rainfall = rng.uniform(*rain_r)
        temperature = rng.uniform(*temp_r)
        traffic_key = rng.choice(list(TRAFFIC_MAP.keys()))
        traffic_value = TRAFFIC_MAP[traffic_key] + float(np_rng.normal(0, 4))
        traffic_value = max(5.0, min(100.0, traffic_value))

        # Correlate condition probability slightly with steep slope + heavy rain
        if rainfall > 140 and slope > 22:
            cond_choice = rng.choices(
                ["NORMAL", "DAMAGED", "WATERLOGGED", "LANDSLIDE"],
                weights=[0.1, 0.25, 0.3, 0.35],
            )[0]
        else:
            cond_choice = rng.choices(
                ["NORMAL", "DAMAGED", "WATERLOGGED", "LANDSLIDE"],
                weights=[0.45, 0.25, 0.18, 0.12],
            )[0]

        condition_value = CONDITION_MAP[cond_choice] + float(np_rng.normal(0, 5))
        condition_value = max(0.0, min(100.0, condition_value))

        base_score = compute_physical_risk_score(
            rainfall, temperature, traffic_value, elevation, slope, condition_value
        )
        noisy_score = max(3.0, min(100.0, base_score + float(np_rng.normal(0, 1.8))))
        level = score_to_level(noisy_score)

        rows.append(
            {
                "rainfall": round(rainfall, 2),
                "temperature": round(temperature, 2),
                "traffic_value": round(traffic_value, 2),
                "elevation": round(elevation, 2),
                "slope": round(slope, 2),
                "condition_value": round(condition_value, 2),
                "risk_score": round(noisy_score, 2),
                "risk_level": level,
            }
        )

    return pd.DataFrame(rows)


def train_and_save(model_path: str | None = None) -> dict:
    if model_path is None:
        model_path = os.path.join(os.path.dirname(__file__), "model.pkl")

    df = generate_dataset(8000)
    X = df[FEATURE_NAMES]
    y_cls = df["risk_level"]
    y_reg = df["risk_score"]

    X_train, X_test, yc_train, yc_test, yr_train, yr_test = train_test_split(
        X, y_cls, y_reg, test_size=0.2, random_state=42
    )

    classifier = RandomForestClassifier(
        n_estimators=160,
        max_depth=16,
        random_state=42,
        n_jobs=-1,
    )
    classifier.fit(X_train, yc_train)

    regressor = RandomForestRegressor(
        n_estimators=160,
        max_depth=16,
        random_state=42,
        n_jobs=-1,
    )
    regressor.fit(X_train, yr_train)

    cls_preds = classifier.predict(X_test)
    reg_preds = regressor.predict(X_test)
    acc = accuracy_score(yc_test, cls_preds)
    mae = mean_absolute_error(yr_test, reg_preds)

    bundle = {
        "classifier": classifier,
        "regressor": regressor,
        "feature_names": FEATURE_NAMES,
        "accuracy": round(float(acc), 4),
        "mae": round(float(mae), 4),
    }

    joblib.dump(bundle, model_path)
    print(f"6-Factor ML bundle trained! Classifier Acc={acc:.2%}, Regressor MAE={mae:.2f}%")
    print(f"Saved model bundle to {model_path}")
    return bundle


if __name__ == "__main__":
    train_and_save()
