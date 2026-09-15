import pandas as pd
import random
import joblib

from sklearn.ensemble import RandomForestClassifier


# Generate sample training data
data = []

for _ in range(500):

    rainfall = random.randint(0, 200)

    traffic = random.choice([
        "LOW",
        "MEDIUM",
        "HIGH"
    ])

    condition = random.choice([
        "NORMAL",
        "DAMAGED",
        "WATERLOGGED",
        "LANDSLIDE"
    ])

    # Convert traffic into numbers
    traffic_value = {
        "LOW": 10,
        "MEDIUM": 40,
        "HIGH": 70
    }[traffic]

    # Convert road condition into risk values
    condition_value = {
        "NORMAL": 10,
        "DAMAGED": 35,
        "WATERLOGGED": 65,
        "LANDSLIDE": 90
    }[condition]

    # Calculate synthetic risk
    risk = (
        rainfall * 0.5
        + traffic_value * 0.2
        + condition_value * 0.3
    )

    if risk < 40:
        risk_level = "LOW"
    elif risk < 70:
        risk_level = "MEDIUM"
    else:
        risk_level = "HIGH"

    data.append([
        rainfall,
        traffic_value,
        condition_value,
        risk_level
    ])


df = pd.DataFrame(
    data,
    columns=[
        "rainfall",
        "traffic",
        "condition",
        "risk_level"
    ]
)


# Features
X = df[
    [
        "rainfall",
        "traffic",
        "condition"
    ]
]

# Target
y = df["risk_level"]


# Train model
model = RandomForestClassifier(
    n_estimators=100,
    random_state=42
)

model.fit(X, y)


# Save model
joblib.dump(model, "app/ml/model.pkl")

print("Model trained successfully!")
print("Model saved to app/ml/model.pkl")