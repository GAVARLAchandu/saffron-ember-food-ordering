"""Shared response schemas."""

from typing import Any, Optional
from pydantic import BaseModel


class MessageResponse(BaseModel):
    message: str
    detail: Optional[str] = None


class HealthResponse(BaseModel):
    status: str
    app_name: str
    environment: str
    supabase_configured: bool
    currency_code: str
    currency_symbol: str


class ErrorResponse(BaseModel):
    error: str
    detail: Any = None
