"""Cart quote, checkout, and order schemas."""

from datetime import datetime
from decimal import Decimal
from typing import Dict, List, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.enums import OrderStatus, PaymentMethod, PaymentStatus


class CartItemInput(BaseModel):
    product_id: UUID
    quantity: int = Field(..., ge=1, le=25)


class OrderQuoteRequest(BaseModel):
    items: List[CartItemInput] = Field(..., min_length=1, max_length=50)


class PricedItemOut(BaseModel):
    product_id: UUID
    product_name: str
    product_image_url: Optional[str] = None
    unit_price: Decimal
    quantity: int
    line_total: Decimal


class OrderQuoteOut(BaseModel):
    items: List[PricedItemOut]
    currency_code: str
    currency_symbol: str
    subtotal: Decimal
    tax_rate: Decimal
    tax_amount: Decimal
    delivery_fee: Decimal
    free_delivery_threshold: Decimal
    amount_to_free_delivery: Decimal
    discount_amount: Decimal
    total_amount: Decimal


class DeliveryAddressPayload(BaseModel):
    street_line1: str = Field(..., min_length=4, max_length=200)
    street_line2: Optional[str] = Field(default=None, max_length=200)
    city: str = Field(..., min_length=2, max_length=80)
    state: str = Field(..., min_length=2, max_length=80)
    postal_code: str = Field(..., min_length=3, max_length=15)
    landmark: Optional[str] = Field(default=None, max_length=160)

    def format_text(self) -> str:
        parts = [self.street_line1]
        if self.street_line2:
            parts.append(self.street_line2)
        parts.append(f"{self.city}, {self.state} {self.postal_code}")
        if self.landmark:
            parts.append(f"Landmark: {self.landmark}")
        return ", ".join(p.strip() for p in parts if p and p.strip())


class OrderCreateRequest(BaseModel):
    """Note: Prices, taxes, delivery fees, and totals are NEVER accepted from the client."""

    items: List[CartItemInput] = Field(..., min_length=1, max_length=50)
    customer_name: str = Field(..., min_length=2, max_length=120)
    customer_email: EmailStr
    customer_phone: str = Field(..., min_length=7, max_length=20)
    delivery_address: DeliveryAddressPayload
    special_instructions: Optional[str] = Field(default=None, max_length=500)
    payment_method: PaymentMethod = PaymentMethod.COD
    save_address: bool = False
    address_label: Optional[str] = Field(default="Home", max_length=40)

    @field_validator("customer_name", "customer_phone", "special_instructions", mode="before")
    @classmethod
    def clean_str(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()
        return s or None


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    order_id: UUID
    product_id: Optional[UUID] = None
    product_name: str
    product_image_url: Optional[str] = None
    unit_price: Decimal
    quantity: int
    line_total: Decimal


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    order_number: str
    user_id: UUID
    status: OrderStatus
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    payment_reference: Optional[str] = None
    currency_code: str
    subtotal: Decimal
    tax_rate: Decimal
    tax_amount: Decimal
    delivery_fee: Decimal
    discount_amount: Decimal
    total_amount: Decimal
    customer_name: str
    customer_email: str
    customer_phone: str
    delivery_address_json: Dict
    delivery_address_text: str
    special_instructions: Optional[str] = None
    cancellation_reason: Optional[str] = None
    placed_at: Optional[datetime] = None
    confirmed_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    items: List[OrderItemOut] = Field(default_factory=list)


class OrderStatusUpdateRequest(BaseModel):
    status: OrderStatus
    cancellation_reason: Optional[str] = Field(default=None, max_length=300)


class OrderCancelRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=300)


class OrderListOut(BaseModel):
    items: List[OrderOut]
    total: int
    page: int
    page_size: int
    total_pages: int
