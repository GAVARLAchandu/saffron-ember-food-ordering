"""User profile and saved address schemas."""

from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.enums import UserRole


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    full_name: str
    phone: Optional[str] = None
    role: UserRole = UserRole.CUSTOMER
    avatar_url: Optional[str] = None
    is_active: bool = True
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=20)
    avatar_url: Optional[str] = Field(default=None, max_length=500)

    @field_validator("full_name", "phone", "avatar_url", mode="before")
    @classmethod
    def strip_strings(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = v.strip()
        return s or None


class AddressBase(BaseModel):
    label: str = Field(default="Home", min_length=1, max_length=40)
    recipient_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=7, max_length=20)
    street_line1: str = Field(..., min_length=4, max_length=200)
    street_line2: Optional[str] = Field(default=None, max_length=200)
    city: str = Field(..., min_length=2, max_length=80)
    state: str = Field(..., min_length=2, max_length=80)
    postal_code: str = Field(..., min_length=3, max_length=15)
    landmark: Optional[str] = Field(default=None, max_length=160)
    is_default: bool = False

    @field_validator(
        "label",
        "recipient_name",
        "phone",
        "street_line1",
        "street_line2",
        "city",
        "state",
        "postal_code",
        "landmark",
        mode="before",
    )
    @classmethod
    def clean_fields(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()
        return s or None


class AddressCreate(AddressBase):
    pass


class AddressUpdate(BaseModel):
    label: Optional[str] = Field(default=None, min_length=1, max_length=40)
    recipient_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=20)
    street_line1: Optional[str] = Field(default=None, min_length=4, max_length=200)
    street_line2: Optional[str] = Field(default=None, max_length=200)
    city: Optional[str] = Field(default=None, min_length=2, max_length=80)
    state: Optional[str] = Field(default=None, min_length=2, max_length=80)
    postal_code: Optional[str] = Field(default=None, min_length=3, max_length=15)
    landmark: Optional[str] = Field(default=None, max_length=160)
    is_default: Optional[bool] = None


class AddressOut(AddressBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class AdminCustomerOut(ProfileOut):
    order_count: int = 0
    total_spent: float = 0.0
    last_order_at: Optional[datetime] = None


class AdminCustomerUpdate(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[UserRole] = None
