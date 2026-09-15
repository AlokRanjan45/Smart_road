def calculate_route_score(road):

    risk_score = road.get("risk_score", 0)

    if road.get("blocked", False):
        return 1000

    return risk_score


def get_risk_level(risk_score):

    if risk_score < 40:
        return "LOW"

    elif risk_score < 70:
        return "MEDIUM"

    else:
        return "HIGH"