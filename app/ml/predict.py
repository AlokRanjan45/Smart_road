import os
import joblib
import pandas as pd
from app.ml.train_model import (
    CONDITION_MAP,
    FEATURE_NAMES,
    TRAFFIC_MAP,
    score_to_level,
    train_and_save,
)

MODEL_PATH = os.path.join(os.path.dirname(__file__), "model.pkl")


def _load_bundle() -> dict:
    if not os.path.exists(MODEL_PATH):
        return train_and_save(MODEL_PATH)
    loaded = joblib.load(MODEL_PATH)
    if not isinstance(loaded, dict) or "classifier" not in loaded or "regressor" not in loaded:
        return train_and_save(MODEL_PATH)
    return loaded


_bundle = _load_bundle()


def _parse_traffic_value(traffic_level: str | float | int) -> tuple[str, float]:
    if isinstance(traffic_level, (int, float)):
        val = max(0.0, min(100.0, float(traffic_level)))
        if val >= 85:
            return "GRIDLOCK", val
        if val >= 60:
            return "HIGH", val
        if val >= 30:
            return "MEDIUM", val
        return "LOW", val

    key = (traffic_level or "MEDIUM").strip().upper()
    if key in ("HEAVY", "SEVERE"):
        key = "HIGH"
    elif key in ("MODERATE",):
        key = "MEDIUM"
    elif key in ("LIGHT", "FREE"):
        key = "LOW"
    return key, TRAFFIC_MAP.get(key, 45.0)


def _parse_condition_value(condition: str, landslide_prob: float | None = None) -> tuple[str, float]:
    cond_key = (condition or "NORMAL").strip().upper()
    if cond_key in ("POOR", "REPAIR"):
        cond_key = "DAMAGED"
    elif cond_key in ("GOOD", "CLEAR"):
        cond_key = "NORMAL"

    base_val = CONDITION_MAP.get(cond_key, 10.0)
    if landslide_prob is not None:
        lp = max(0.0, min(100.0, float(landslide_prob)))
        # Combine explicit landslide probability with road surface condition
        cond_val = round(max(lp, (lp * 0.75 + base_val * 0.25)), 2)
        return cond_key, min(100.0, cond_val)
    return cond_key, base_val


def _compute_factor_breakdown(
    rainfall: float,
    temperature: float,
    traffic_value: float,
    elevation: float,
    slope: float,
    condition_value: float,
) -> dict:
    rain_pts = min(30.0, (max(0.0, rainfall) / 260.0) * 30.0)
    if temperature <= 0:
        temp_pts = min(14.0, 8.0 + abs(temperature) * 0.45)
    elif temperature < 6:
        temp_pts = (6.0 - temperature) * 1.2
    elif temperature > 36:
        temp_pts = min(12.0, (temperature - 36.0) * 0.85)
    else:
        temp_pts = 1.0

    traffic_pts = (max(0.0, min(100.0, traffic_value)) / 100.0) * 14.0
    elev_pts = min(12.0, (max(0.0, elevation) / 3500.0) * 12.0)
    slope_pts = min(14.0, (max(0.0, slope) / 45.0) * 14.0) + min(
        8.0, ((max(0.0, rainfall) / 220.0) * (max(0.0, slope) / 35.0)) * 8.0
    )
    cond_pts = (max(0.0, min(100.0, condition_value)) / 100.0) * 28.0

    total = max(1e-6, rain_pts + temp_pts + traffic_pts + elev_pts + slope_pts + cond_pts)
    rain_pct = round((rain_pts / total) * 100)
    temp_pct = round((temp_pts / total) * 100)
    traffic_pct = round((traffic_pts / total) * 100)
    elev_pct = round((elev_pts / total) * 100)
    slope_pct = round((slope_pts / total) * 100)
    cond_pct = max(0, 100 - (rain_pct + temp_pct + traffic_pct + elev_pct + slope_pct))

    return {
        "rainfall_pct": rain_pct,
        "temperature_pct": temp_pct,
        "traffic_pct": traffic_pct,
        "elevation_pct": elev_pct,
        "slope_pct": slope_pct,
        "landslide_condition_pct": cond_pct,
        "terrain_slope_pct": elev_pct + slope_pct,
    }


def _build_explanation_and_recommendation(
    risk_level: str,
    rainfall: float,
    temperature: float,
    traffic_key: str,
    elevation: float,
    slope: float,
    cond_key: str,
    condition_value: float,
) -> tuple[str, str]:
    reasons = []
    if rainfall >= 120:
        reasons.append(f"heavy rainfall ({rainfall:.0f} mm)")
    elif rainfall >= 45:
        reasons.append(f"moderate rainfall ({rainfall:.0f} mm)")

    if temperature <= 4:
        reasons.append(f"sub-zero/freezing ice hazard ({temperature:.1f}°C)")
    elif temperature >= 38:
        reasons.append(f"extreme heat asphalt stress ({temperature:.1f}°C)")

    if elevation >= 1500:
        reasons.append(f"high mountain altitude ({elevation:.0f} m)")
    if slope >= 20:
        reasons.append(f"steep {slope:.0f}° slope gradient")

    if cond_key == "LANDSLIDE" or condition_value >= 75:
        reasons.append(f"critical landslide probability ({condition_value:.0f}%)")
    elif cond_key in ("WATERLOGGED", "DAMAGED") or condition_value >= 40:
        reasons.append(f"{cond_key.lower()} road surface ({condition_value:.0f}% hazard index)")

    if traffic_key in ("HIGH", "GRIDLOCK"):
        reasons.append(f"{traffic_key.lower()} traffic congestion")

    if not reasons:
        reasons.append("favorable weather, gentle terrain, and clear road conditions")

    explanation = f"Predicted {risk_level} risk driven by " + ", ".join(reasons) + "."

    if risk_level == "CRITICAL":
        rec = "CRITICAL ALERT: Halt dispatch on this corridor immediately and divert fleet to an all-weather NH bypass."
    elif risk_level == "HIGH":
        rec = "HIGH HAZARD: Reroute heavy cargo via safer alternate National Highway; deploy only with escort clearance."
    elif risk_level == "MEDIUM":
        rec = "MODERATE CAUTION: Maintain reduced convoy speed, monitor live rainfall/slope telemetry, and keep bypass ready."
    else:
        rec = "SAFE CORRIDOR: Normal logistics transit cleared; standard highway speed limits apply."

    return explanation, rec


def predict_risk(
    rainfall: float = 0.0,
    traffic_level: str = "MEDIUM",
    condition: str = "NORMAL",
    temperature: float = 25.0,
    elevation: float = 150.0,
    slope: float = 5.0,
    landslide_prob: float | None = None,
) -> dict:
    traffic_key, traffic_val = _parse_traffic_value(traffic_level)
    cond_key, cond_val = _parse_condition_value(condition, landslide_prob)

    features_df = pd.DataFrame(
        [
            {
                "rainfall": float(rainfall),
                "temperature": float(temperature),
                "traffic_value": float(traffic_val),
                "elevation": float(elevation),
                "slope": float(slope),
                "condition_value": float(cond_val),
            }
        ],
        columns=FEATURE_NAMES,
    )

    reg_score = float(_bundle["regressor"].predict(features_df)[0])
    reg_score = round(max(3.0, min(100.0, reg_score)), 1)
    cls_level = str(_bundle["classifier"].predict(features_df)[0])
    derived_level = score_to_level(reg_score)
    # Keep level aligned with score thresholds for UI consistency while leveraging RF
    risk_level = derived_level if abs(reg_score - 50) > 3 else cls_level

    breakdown = _compute_factor_breakdown(
        rainfall, temperature, traffic_val, elevation, slope, cond_val
    )
    explanation, recommendation = _build_explanation_and_recommendation(
        risk_level, rainfall, temperature, traffic_key, elevation, slope, cond_key, cond_val
    )

    return {
        "risk_level": risk_level,
        "risk_score": reg_score,
        "inputs": {
            "rainfall": round(float(rainfall), 1),
            "temperature": round(float(temperature), 1),
            "traffic_level": traffic_key,
            "traffic_value": round(float(traffic_val), 1),
            "elevation": round(float(elevation), 1),
            "slope": round(float(slope), 1),
            "condition": cond_key,
            "landslide_prob": round(float(cond_val), 1),
        },
        "factors_breakdown": breakdown,
        "explanation": explanation,
        "safety_recommendation": recommendation,
        "model_metrics": {
            "classifier_accuracy": _bundle.get("accuracy"),
            "regressor_mae": _bundle.get("mae"),
        },
    }
