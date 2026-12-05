from typing import Optional
from pydantic import BaseModel, Field


class UserSignUp(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)
    username: str = Field(..., min_length=3, max_length=50)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=4, max_length=128)
    role: str = Field(default="dispatcher")  # "dispatcher" or "driver"
    phone: Optional[str] = None
    company_name: Optional[str] = "RoutePulse Logistics"
    vehicle_id: Optional[str] = None


class UserSignIn(BaseModel):
    email_or_username: str = Field(..., min_length=2)
    password: str = Field(..., min_length=1)


class UserPublic(BaseModel):
    user_id: str
    username: str
    email: str
    full_name: str
    role: str
    phone: Optional[str] = None
    company_name: Optional[str] = None
    vehicle_id: Optional[str] = None
    created_at: str
