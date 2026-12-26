"""Order creation, retrieval, and lifecycle transition service."""

from datetime import datetime, timezone
import logging
from typing import Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException, status
from supabase import Client

from app.config import Settings, get_settings
from app.models.enums import (
    CUSTOMER_CANCELLABLE_STATUSES,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
    can_transition_status,
)
from app.schemas.order import OrderCreateRequest, OrderOut
from app.services.payment_service import get_payment_provider
from app.services.pricing_service import calculate_order_quote

logger = logging.getLogger(__name__)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def attach_items_to_orders(supabase: Client, orders: List[dict]) -> List[OrderOut]:
    if not orders:
        return []

    order_ids = [str(o["id"]) for o in orders]
    items_resp = (
        supabase.table("order_items")
        .select("*")
        .in_("order_id", order_ids)
        .execute()
    )
    grouped: Dict[str, List[dict]] = {}
    for item in items_resp.data or []:
        grouped.setdefault(str(item["order_id"]), []).append(item)

    results: List[OrderOut] = []
    for order in orders:
        merged = {**order, "items": grouped.get(str(order["id"]), [])}
        results.append(OrderOut.model_validate(merged))
    return results


def create_order(
    supabase: Client,
    user_id: UUID,
    payload: OrderCreateRequest,
    settings: Optional[Settings] = None,
) -> OrderOut:
    """Create an order with server-authoritative pricing and rollback safety."""
    cfg = settings or get_settings()

    # Validate payment provider before touching the database
    payment_provider = get_payment_provider(payload.payment_method)

    # Recalculate authoritative quote from live product catalog
    quote = calculate_order_quote(supabase, payload.items, cfg)

    # Optionally save address to customer address book
    if payload.save_address:
        try:
            addr_row = {
                "user_id": str(user_id),
                "label": payload.address_label or "Home",
                "recipient_name": payload.customer_name,
                "phone": payload.customer_phone,
                "street_line1": payload.delivery_address.street_line1,
                "street_line2": payload.delivery_address.street_line2,
                "city": payload.delivery_address.city,
                "state": payload.delivery_address.state,
                "postal_code": payload.delivery_address.postal_code,
                "landmark": payload.delivery_address.landmark,
                "is_default": False,
            }
            supabase.table("addresses").insert(addr_row).execute()
        except Exception as exc:  # Non-fatal: order should still succeed
            logger.warning("Could not save address during checkout: %s", exc)

    order_payload = {
        "user_id": str(user_id),
        "status": OrderStatus.PENDING.value,
        "payment_method": payload.payment_method.value,
        "payment_status": PaymentStatus.PENDING.value,
        "currency_code": quote.currency_code,
        "subtotal": float(quote.subtotal),
        "tax_rate": float(quote.tax_rate),
        "tax_amount": float(quote.tax_amount),
        "delivery_fee": float(quote.delivery_fee),
        "discount_amount": float(quote.discount_amount),
        "total_amount": float(quote.total_amount),
        "customer_name": payload.customer_name,
        "customer_email": str(payload.customer_email),
        "customer_phone": payload.customer_phone,
        "delivery_address_json": payload.delivery_address.model_dump(),
        "delivery_address_text": payload.delivery_address.format_text(),
        "special_instructions": payload.special_instructions,
        "placed_at": _utc_now_iso(),
    }

    order_resp = supabase.table("orders").insert(order_payload).execute()
    if not order_resp.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create order record.",
        )

    order_row = order_resp.data[0]
    order_id = str(order_row["id"])
    order_number = order_row.get("order_number", order_id[:8].upper())

    payment_result = payment_provider.initialize_payment(
        amount=quote.total_amount,
        currency_code=quote.currency_code,
        order_ref=order_number,
        customer_email=str(payload.customer_email),
    )

    items_payload = [
        {
            "order_id": order_id,
            "product_id": str(item.product_id),
            "product_name": item.product_name,
            "product_image_url": item.product_image_url,
            "unit_price": float(item.unit_price),
            "quantity": item.quantity,
            "line_total": float(item.line_total),
        }
        for item in quote.items
    ]

    try:
        items_resp = supabase.table("order_items").insert(items_payload).execute()
        if not items_resp.data:
            raise RuntimeError("Order items insert returned empty response.")
    except Exception as exc:
        logger.error("Order items insert failed for %s; rolling back order.", order_id)
        try:
            supabase.table("orders").delete().eq("id", order_id).execute()
        except Exception:
            logger.exception("Failed to roll back orphan order %s", order_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save order items. Order was not placed.",
        ) from exc

    # Persist payment reference / status returned by provider
    update_fields = {
        "payment_status": payment_result.payment_status.value,
        "payment_reference": payment_result.payment_reference,
    }
    updated_resp = (
        supabase.table("orders")
        .update(update_fields)
        .eq("id", order_id)
        .execute()
    )
    final_order = updated_resp.data[0] if updated_resp.data else {**order_row, **update_fields}
    logger.info("Order %s placed successfully (total=%s %s).", order_number, quote.total_amount, quote.currency_code)
    return OrderOut.model_validate({**final_order, "items": items_resp.data})


def update_order_status(
    supabase: Client,
    order_id: UUID,
    target_status: OrderStatus,
    cancellation_reason: Optional[str] = None,
) -> OrderOut:
    """Admin-side validated status transition."""
    resp = supabase.table("orders").select("*").eq("id", str(order_id)).limit(1).execute()
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")

    order = resp.data[0]
    current_status = OrderStatus(order["status"])

    if not can_transition_status(current_status, target_status):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot transition order from '{current_status.value}' to '{target_status.value}'.",
        )

    updates: Dict[str, object] = {"status": target_status.value}
    now_iso = _utc_now_iso()

    if target_status == OrderStatus.CONFIRMED and not order.get("confirmed_at"):
        updates["confirmed_at"] = now_iso
    elif target_status == OrderStatus.DELIVERED:
        updates["delivered_at"] = now_iso
        # For Cash on Delivery, marking Delivered implies cash was collected.
        if order.get("payment_method") == PaymentMethod.COD.value:
            updates["payment_status"] = PaymentStatus.PAID.value
    elif target_status == OrderStatus.CANCELLED:
        updates["cancelled_at"] = now_iso
        if cancellation_reason:
            updates["cancellation_reason"] = cancellation_reason.strip()

    updated = supabase.table("orders").update(updates).eq("id", str(order_id)).execute()
    row = updated.data[0] if updated.data else {**order, **updates}
    return attach_items_to_orders(supabase, [row])[0]


def cancel_customer_order(
    supabase: Client,
    order_id: UUID,
    user_id: UUID,
    reason: Optional[str] = None,
) -> OrderOut:
    """Allow customers to cancel only their own Pending/Confirmed orders."""
    resp = (
        supabase.table("orders")
        .select("*")
        .eq("id", str(order_id))
        .eq("user_id", str(user_id))
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")

    order = resp.data[0]
    current_status = OrderStatus(order["status"])
    if current_status not in CUSTOMER_CANCELLABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Orders in '{current_status.value}' status cannot be cancelled online. "
                "Please contact the restaurant."
            ),
        )

    updates = {
        "status": OrderStatus.CANCELLED.value,
        "cancelled_at": _utc_now_iso(),
        "cancellation_reason": (reason or "Cancelled by customer").strip(),
    }
    updated = supabase.table("orders").update(updates).eq("id", str(order_id)).execute()
    row = updated.data[0] if updated.data else {**order, **updates}
    return attach_items_to_orders(supabase, [row])[0]
