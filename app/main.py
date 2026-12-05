import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from app.config.database import check_database_connection, get_database_mode
from app.routes.alert_routes import router as alert_router
from app.routes.auth_routes import router as auth_router, seed_default_users
from app.routes.dashboard_routes import router as dashboard_router
from app.routes.prediction_routes import router as prediction_router
from app.routes.road_routes import router as road_router
from app.routes.route_routes import router as route_router
from app.routes.vehicle_routes import router as vehicle_router
from app.routes.weather_routes import router as weather_router
from app.services.seed_data import seed_initial_data


@asynccontextmanager
async def lifespan(app: FastAPI):
    seed_default_users()
    seed_initial_data()
    yield


app = FastAPI(
    title="Smart Road Intelligence System",
    description="AI-powered road monitoring, multi-factor risk prediction, authentication, and NH route recommendation system",
    version="2.0.0",
    lifespan=lifespan,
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
    return RedirectResponse(url="/app/")


@app.get("/health")
def health():
    database_status = check_database_connection()
    return {
        "backend": "healthy",
        "database": "connected" if database_status else "resilient_local_fallback",
        "database_mode": get_database_mode(),
    }


app.include_router(auth_router, prefix="/api/auth", tags=["Authentication"])
app.include_router(vehicle_router, prefix="/api/vehicles", tags=["Vehicles"])
app.include_router(road_router, prefix="/api/roads", tags=["Roads"])
app.include_router(prediction_router, prefix="/api/prediction", tags=["AI Risk Prediction"])
app.include_router(weather_router, prefix="/api/weather", tags=["Weather"])
app.include_router(alert_router, prefix="/api/alerts", tags=["Alerts"])
app.include_router(route_router, prefix="/api/routes", tags=["Route Recommendation"])
app.include_router(dashboard_router, prefix="/api/dashboard", tags=["Dashboard"])

_frontend_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "frontend")
if os.path.isdir(_frontend_dir):
    app.mount("/app", StaticFiles(directory=_frontend_dir, html=True), name="frontend")
