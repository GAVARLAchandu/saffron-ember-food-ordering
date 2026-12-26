"""Customer order placement, history, detail, and cancellation routes."""

import math
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.database import get_supabase_admin
from app.dependencies.auth import get_current_user
from app.models.enums import OrderStatus, UserRole
from app.schemas.order import (
    OrderCancelRequest,
    OrderCreateRequest,
    OrderListOut,
    OrderOut,
)
from app.schemas.user import ProfileOut
from app.services.order_service import (
    attach_items_to_orders,
    cancel_customer_order,
    create_order,
)

router = APIRouter(prefix="/orders", tags=["Orders"])


@router.post(
    "",
    response_model=OrderOut,
    status_code=status.HTTP_201_CREATED,
    summary="Place a new order (prices calculated server-side)",
)
def place_order(
    payload: OrderCreateRequest,
    current_user: ProfileOut = Depends(get_current_user),
) -> OrderOut:
    supabase = get_supabase_admin()
    return create_order(supabase, user_id=current_user.id, payload=payload)


@router.get("/my", response_model=OrderListOut, summary="List authenticated customer's orders")
def list_my_orders(
    status_filter: Optional[OrderStatus] = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    current_user: ProfileOut = Depends(get_current_user),
) -> OrderListOut:
    supabase = get_supabase_admin()
    query = (
        supabase.table("orders")
        .select("*", count="exact")
        .eq("user_id", str(current_user.id))
        .order("created_at", desc=True)
    )
    if status_filter:
        query = query.eq("status", status_filter.value)

    start = (page - 1) * page_size
    end = start + page_size - 1
    resp = query.range(start, end).execute()

    rows = resp.data or []
    total = resp.count if resp.count is not None else len(rows)
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    return OrderListOut(
        items=attach_items_to_orders(supabase, rows),
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/{order_id_or_number}",
    response_model=OrderOut,
    summary="Get order details (owner or admin only)",
)
def get_order_detail(
    order_id_or_number: str,
    current_user: ProfileOut = Depends(get_current_user),
) -> OrderOut:
    supabase = get_supabase_admin()
    query = supabase.table("orders").select("*")
    try:
        UUID(order_id_or_number)
        resp = query.eq("id", order_id_or_number).limit(1).execute()
    except ValueError:
        resp = query.eq("order_number", order_id_or_number.upper()).limit(1).execute()

    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")

    order_row = resp.data[0]
    is_owner = str(order_row["user_id"]) == str(current_user.id)
    is_admin = current_user.role == UserRole.ADMIN

    if not is_owner and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this order.",
        )
    return attach_items_to_orders(supabase, [order_row])[0]


@router.post(
    "/{order_id}/cancel",
    response_model=OrderOut,
    summary="Cancel a Pending or Confirmed order owned by the current customer",
)
def cancel_my_order(
    order_id: UUID,
    payload: OrderCancelRequest = OrderCancelRequest(),
    current_user: ProfileOut = Depends(get_current_user),
) -> OrderOut:
    supabase = get_supabase_admin()
    return cancel_customer_order(
        supabase,
        order_id=order_id,
        user_id=current_user.id,
        reason=payload.reason,
    )
