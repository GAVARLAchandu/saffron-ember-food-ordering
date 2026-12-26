"""Product schemas."""

from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.category import slugify


class ProductBase(BaseModel):
    category_id: Optional[UUID] = None
    name: str = Field(..., min_length=2, max_length=120)
    slug: Optional[str] = Field(default=None, max_length=140)
    description: str = Field(..., min_length=10, max_length=1200)
    price: Decimal = Field(..., gt=Decimal("0"), max_digits=10, decimal_places=2)
    compare_at_price: Optional[Decimal] = Field(
        default=None, gt=Decimal("0"), max_digits=10, decimal_places=2
    )
    image_url: Optional[str] = Field(default=None, max_length=600)
    is_vegetarian: bool = False
    is_spicy: bool = False
    spice_level: int = Field(default=0, ge=0, le=3)
    prep_time_minutes: int = Field(default=20, ge=1, le=180)
    calories: Optional[int] = Field(default=None, ge=0, le=5000)
    is_featured: bool = False
    is_available: bool = True

    @field_validator("slug", mode="before")
    @classmethod
    def normalize_slug(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not str(v).strip():
            return None
        return slugify(str(v))

    @model_validator(mode="after")
    def check_compare_price(self) -> "ProductBase":
        if self.compare_at_price is not None and self.compare_at_price < self.price:
            raise ValueError("compare_at_price must be greater than or equal to price.")
        return self


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    category_id: Optional[UUID] = None
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    slug: Optional[str] = Field(default=None, max_length=140)
    description: Optional[str] = Field(default=None, min_length=10, max_length=1200)
    price: Optional[Decimal] = Field(default=None, gt=Decimal("0"), max_digits=10, decimal_places=2)
    compare_at_price: Optional[Decimal] = Field(
        default=None, gt=Decimal("0"), max_digits=10, decimal_places=2
    )
    image_url: Optional[str] = Field(default=None, max_length=600)
    is_vegetarian: Optional[bool] = None
    is_spicy: Optional[bool] = None
    spice_level: Optional[int] = Field(default=None, ge=0, le=3)
    prep_time_minutes: Optional[int] = Field(default=None, ge=1, le=180)
    calories: Optional[int] = Field(default=None, ge=0, le=5000)
    is_featured: Optional[bool] = None
    is_available: Optional[bool] = None

    @field_validator("slug", mode="before")
    @classmethod
    def normalize_slug(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not str(v).strip():
            return None
        return slugify(str(v))


class ProductCategorySummary(BaseModel):
    id: UUID
    name: str
    slug: str


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    category_id: Optional[UUID] = None
    category: Optional[ProductCategorySummary] = None
    name: str
    slug: str
    description: str
    price: Decimal
    compare_at_price: Optional[Decimal] = None
    image_url: Optional[str] = None
    is_vegetarian: bool = False
    is_spicy: bool = False
    spice_level: int = 0
    prep_time_minutes: int = 20
    calories: Optional[int] = None
    is_featured: bool = False
    is_available: bool = True
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ProductListOut(BaseModel):
    items: List[ProductOut]
    total: int
    page: int
    page_size: int
    total_pages: int


class ImageUploadOut(BaseModel):
    image_url: str
    path: str
    bucket: str
    content_type: str
    size_bytes: int
