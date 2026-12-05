import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Header, HTTPException
from app.config.database import sessions_collection, users_collection
from app.models.user import UserSignIn, UserSignUp

router = APIRouter()


def _hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        100_000,
    ).hex()
    return salt, digest


def _verify_password(password: str, salt: str, expected_hash: str) -> bool:
    _, computed = _hash_password(password, salt)
    return hmac.compare_digest(computed, expected_hash)


def _normalize_role(role: str | None) -> str:
    val = (role or "dispatcher").strip().lower()
    if val in ("driver", "vehicle_driver"):
        return "driver"
    if val in ("admin",):
        return "admin"
    return "dispatcher"


def _public_user(user_doc: dict) -> dict:
    return {
        "user_id": user_doc["user_id"],
        "username": user_doc["username"],
        "email": user_doc["email"],
        "full_name": user_doc["full_name"],
        "role": user_doc["role"],
        "phone": user_doc.get("phone"),
        "company_name": user_doc.get("company_name"),
        "vehicle_id": user_doc.get("vehicle_id"),
        "created_at": user_doc["created_at"],
    }


def _issue_session_token(user_doc: dict) -> str:
    token = secrets.token_hex(32)
    sessions_collection.insert_one(
        {
            "token": token,
            "user_id": user_doc["user_id"],
            "role": user_doc["role"],
            "created_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }
    )
    return token


def seed_default_users() -> None:
    defaults = [
        {
            "user_id": "USR-9BA99A04",
            "username": "dispatcher",
            "email": "dispatcher@routepulse.com",
            "full_name": "Chief Route Dispatcher",
            "password_plain": "admin123",
            "role": "dispatcher",
            "phone": "+91 98765 00001",
            "company_name": "RoutePulse Northeast Logistics",
            "vehicle_id": None,
        },
        {
            "user_id": "USR-E0EF64F9",
            "username": "driver_ramesh",
            "email": "driver@routepulse.com",
            "full_name": "Ramesh Sharma",
            "password_plain": "driver123",
            "role": "driver",
            "phone": "+91 98765 43210",
            "company_name": "RoutePulse Northeast Logistics",
            "vehicle_id": "TRK-201",
        },
        {
            "user_id": "USR-ADM00001",
            "username": "admin",
            "email": "admin@routepulse.com",
            "full_name": "System Administrator",
            "password_plain": "admin123",
            "role": "dispatcher",
            "phone": "+91 98765 00000",
            "company_name": "RoutePulse Command Center",
            "vehicle_id": None,
        },
    ]

    for item in defaults:
        existing = users_collection.find_one({"email": item["email"]})
        if existing:
            continue
        salt, pwd_hash = _hash_password(item["password_plain"])
        users_collection.insert_one(
            {
                "user_id": item["user_id"],
                "username": item["username"],
                "email": item["email"],
                "full_name": item["full_name"],
                "role": item["role"],
                "phone": item["phone"],
                "company_name": item["company_name"],
                "vehicle_id": item["vehicle_id"],
                "salt": salt,
                "password_hash": pwd_hash,
                "created_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            }
        )
        print(f"[Seed] Created default user {item['email']}")


@router.post("/signup")
def sign_up(payload: UserSignUp):
    email_norm = payload.email.strip().lower()
    username_norm = payload.username.strip().lower()

    if "@" not in email_norm:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    if users_collection.find_one({"email": email_norm}):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    if users_collection.find_one({"username": username_norm}):
        raise HTTPException(status_code=409, detail="This username is already taken.")

    salt, pwd_hash = _hash_password(payload.password)
    role = _normalize_role(payload.role)
    user_doc = {
        "user_id": f"USR-{uuid.uuid4().hex[:8].upper()}",
        "username": username_norm,
        "email": email_norm,
        "full_name": payload.full_name.strip(),
        "role": role,
        "phone": payload.phone.strip() if payload.phone else None,
        "company_name": payload.company_name.strip() if payload.company_name else "RoutePulse Logistics",
        "vehicle_id": payload.vehicle_id.strip().upper() if payload.vehicle_id else ("TRK-201" if role == "driver" else None),
        "salt": salt,
        "password_hash": pwd_hash,
        "created_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }

    users_collection.insert_one(user_doc)
    token = _issue_session_token(user_doc)

    return {
        "token": token,
        "user": _public_user(user_doc),
        "message": "User registered successfully.",
    }


@router.post("/signin")
def sign_in(payload: UserSignIn):
    identifier = payload.email_or_username.strip().lower()
    if not identifier or not payload.password:
        raise HTTPException(status_code=400, detail="Email/username and password are required.")

    user_doc = users_collection.find_one(
        {"$or": [{"email": identifier}, {"username": identifier}]}
    )
    if not user_doc:
        raise HTTPException(status_code=401, detail="Invalid email/username or password.")

    if not _verify_password(payload.password, user_doc["salt"], user_doc["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email/username or password.")

    token = _issue_session_token(user_doc)
    return {
        "token": token,
        "user": _public_user(user_doc),
        "message": "Sign-in successful.",
    }


@router.get("/me")
def get_current_user(authorization: str | None = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header.")

    token = authorization.split(" ", 1)[1].strip()
    session = sessions_collection.find_one({"token": token})
    if not session:
        raise HTTPException(status_code=401, detail="Session expired or invalid. Please sign in again.")

    user_doc = users_collection.find_one({"user_id": session["user_id"]})
    if not user_doc:
        raise HTTPException(status_code=404, detail="Authenticated user record not found.")

    return {"user": _public_user(user_doc)}


@router.post("/signout")
def sign_out(authorization: str | None = Header(default=None)):
    if authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1].strip()
        sessions_collection.delete_one({"token": token})
    return {"message": "Signed out successfully."}
