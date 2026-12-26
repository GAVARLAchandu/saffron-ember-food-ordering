"""Cart pricing preview endpoint (authoritative server-side calculation)."""

from fastapi import APIRouter

from app.database import get_supabase_admin
from app.schemas.order import OrderQuoteOut, OrderQuoteRequest
from app.services.pricing_service import calculate_order_quote

router = APIRouter(prefix="/cart", tags=["Cart & Pricing"])


@router.post(
    "/quote",
    response_model=OrderQuoteOut,
    summary="Calculate authoritative subtotal, tax, delivery fee, and total for a cart",
)
def quote_cart(payload: OrderQuoteRequest) -> OrderQuoteOut:
    supabase = get_supabase_admin()
    return calculate_order_quote(supabase, payload.items)
