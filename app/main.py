from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config.database import check_database_connection
from app.routes.vehicle_routes import router as vehicle_router
from app.routes.road_routes import router as road_router
from app.routes.prediction_routes import router as prediction_router
from app.routes.weather_routes import router as weather_router
from app.routes.alert_routes import router as alert_router
from app.routes.route_routes import router as route_router
from app.routes.dashboard_routes import router as dashboard_router

app = FastAPI(
    title="Smart Road Intelligence System",
    description="AI-powered road monitoring, vehicle tracking and route recommendation system",
    version="1.0.0"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {
        "message": "Smart Road Backend is running 🚀"
    }


@app.get("/health")
def health():
    database_status = check_database_connection()

    return {
        "backend": "healthy",
        "database": "connected" if database_status else "disconnected"
    }


# Vehicle APIs
app.include_router(
    vehicle_router,
    prefix="/api/vehicles",
    tags=["Vehicles"]
)

# Road APIs
app.include_router(
    road_router,
    prefix="/api/roads",
    tags=["Roads"]
)
app.include_router(
    prediction_router,
    prefix="/api/prediction",
    tags=["AI Risk Prediction"]
)
app.include_router(
    weather_router,
    prefix="/api/weather",
    tags=["Weather"]
)
app.include_router(
    alert_router,
    prefix="/api/alerts",
    tags=["Alerts"]
)
app.include_router(
    route_router,
    prefix="/api/routes",
    tags=["Route Recommendation"]
)
app.include_router(
    dashboard_router,
    prefix="/api/dashboard",
    tags=["Dashboard"]
)