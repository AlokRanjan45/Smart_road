import os
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI")
DATABASE_NAME = os.getenv("DATABASE_NAME", "smart_road")

client = MongoClient(
    MONGO_URI,
    serverSelectionTimeoutMS=30000
)

db = client[DATABASE_NAME]

vehicles_collection = db["vehicles"]
roads_collection = db["roads"]
incidents_collection = db["incidents"]
alerts_collection = db["alerts"]
weather_collection = db["weather"]
routes_collection = db["routes"]


def check_database_connection():
    try:
        client.admin.command("ping")
        return True
    except Exception as e:
        print("MongoDB connection error:", e)
        return False