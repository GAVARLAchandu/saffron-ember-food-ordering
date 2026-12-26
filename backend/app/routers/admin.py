"""Role-protected Admin Dashboard API routes."""

from collections import Counter, defaultdict
from decimal import Decimal
import math
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status

from app.database import get_supabase_admin
from app.dependencies.auth import require_admin
from app.models.enums import OrderStatus
from app.routers.products import _attach_categories
from app.schemas.admin import DashboardOverviewOut, SalesReportOut
from app.schemas.category import CategoryCreate, CategoryOut, CategoryUpdate, slugify
from app.schemas.common import MessageResponse
from app.schemas.order import OrderListOut, OrderOut, OrderStatusUpdateRequest
from app.schemas.product import (
    ImageUploadOut,
    ProductCreate,
    ProductListOut,
    ProductOut,
    ProductUpdate,
)
from app.schemas.user import AdminCustomerOut, AdminCustomerUpdate, ProfileOut
from app.services.analytics_service import get_dashboard_overview, get_sales_report
from app.services.order_service import attach_items_to_orders, update_order_status
from app.services.pricing_service import money
from app.services.storage_service import upload_product_image

router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
    dependencies=[Depends(require_admin)],
)


# --- Dashboard & Analytics ---

@router.get("/dashboard", response_model=DashboardOverviewOut, summary="Admin overview KPIs")
def dashboard_overview() -> DashboardOverviewOut:
    supabase = get_supabase_admin()
    return get_dashboard_overview(supabase)


@router.get("/reports/sales", response_model=SalesReportOut, summary="Sales & revenue report")
def sales_report(days: int = Query(default=30, ge=7, le=365)) -> SalesReportOut:
    supabase = get_supabase_admin()
    return get_sales_report(supabase, days=days)


# --- Product Management ---

@router.get("/products", response_model=ProductListOut, summary="List all products including unavailable")
def admin_list_products(
    search: Optional[str] = Query(default=None, max_length=100),
    category_id: Optional[UUID] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> ProductListOut:
    supabase = get_supabase_admin()
    query = supabase.table("products").select("*", count="exact").order("created_at", desc=True)

    if category_id:
        query = query.eq("category_id", str(category_id))
    if search and search.strip():
        safe = search.strip().replace(",", " ").replace("(", " ").replace(")", " ")
        query = query.or_(f"name.ilike.%{safe}%,description.ilike.%{safe}%")

    start = (page - 1) * page_size
    end = start + page_size - 1
    resp = query.range(start, end).execute()

    rows = resp.data or []
    total = resp.count if resp.count is not None else len(rows)
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    return ProductListOut(
        items=_attach_categories(supabase, rows),
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.post(
    "/products",
    response_model=ProductOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new food item",
)
def admin_create_product(payload: ProductCreate) -> ProductOut:
    supabase = get_supabase_admin()
    data = payload.model_dump()
    data["slug"] = data.get("slug") or slugify(data["name"])
    data["price"] = float(data["price"])
    if data.get("compare_at_price") is not None:
        data["compare_at_price"] = float(data["compare_at_price"])
    if data.get("category_id") is not None:
        data["category_id"] = str(data["category_id"])

    try:
        resp = supabase.table("products").insert(data).execute()
    except Exception as exc:
        msg = str(exc)
        if "duplicate" in msg.lower() or "unique" in msg.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A product with this slug already exists.",
            ) from exc
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg) from exc

    if not resp.data:
        raise HTTPException(status_code=500, detail="Could not create product.")
    return _attach_categories(supabase, resp.data)[0]


@router.patch("/products/{product_id}", response_model=ProductOut, summary="Update a food item")
def admin_update_product(product_id: UUID, payload: ProductUpdate) -> ProductOut:
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update.")
    if "price" in updates and updates["price"] is not None:
        updates["price"] = float(updates["price"])
    if "compare_at_price" in updates and updates["compare_at_price"] is not None:
        updates["compare_at_price"] = float(updates["compare_at_price"])
    if "category_id" in updates and updates["category_id"] is not None:
        updates["category_id"] = str(updates["category_id"])

    supabase = get_supabase_admin()
    try:
        resp = supabase.table("products").update(updates).eq("id", str(product_id)).execute()
    except Exception as exc:
        msg = str(exc)
        if "duplicate" in msg.lower() or "unique" in msg.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A product with this slug already exists.",
            ) from exc
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg) from exc

    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    return _attach_categories(supabase, resp.data)[0]


@router.delete("/products/{product_id}", response_model=MessageResponse, summary="Delete a food item")
def admin_delete_product(product_id: UUID) -> MessageResponse:
    supabase = get_supabase_admin()
    resp = supabase.table("products").delete().eq("id", str(product_id)).execute()
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    return MessageResponse(message="Product deleted successfully.")


@router.post(
    "/products/upload-image",
    response_model=ImageUploadOut,
    status_code=status.HTTP_201_CREATED,
    summary="Upload food product image to Supabase Storage",
)
async def admin_upload_image(file: UploadFile = File(...)) -> ImageUploadOut:
    supabase = get_supabase_admin()
    return await upload_product_image(supabase, file)


# --- Category Management ---

@router.get("/categories", response_model=List[CategoryOut], summary="List all categories")
def admin_list_categories() -> List[CategoryOut]:
    supabase = get_supabase_admin()
    cats_resp = (
        supabase.table("categories")
        .select("*")
        .order("display_order", desc=False)
        .order("name", desc=False)
        .execute()
    )
    prods_resp = supabase.table("products").select("category_id").execute()
    counts = Counter(
        str(p["category_id"]) for p in (prods_resp.data or []) if p.get("category_id")
    )
    return [
        CategoryOut.model_validate({**c, "product_count": counts.get(str(c["id"]), 0)})
        for c in (cats_resp.data or [])
    ]


@router.post(
    "/categories",
    response_model=CategoryOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new food category",
)
def admin_create_category(payload: CategoryCreate) -> CategoryOut:
    supabase = get_supabase_admin()
    data = payload.model_dump()
    data["slug"] = data.get("slug") or slugify(data["name"])
    try:
        resp = supabase.table("categories").insert(data).execute()
    except Exception as exc:
        msg = str(exc)
        if "duplicate" in msg.lower() or "unique" in msg.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A category with this name or slug already exists.",
            ) from exc
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg) from exc

    if not resp.data:
        raise HTTPException(status_code=500, detail="Could not create category.")
    return CategoryOut.model_validate({**resp.data[0], "product_count": 0})


@router.patch("/categories/{category_id}", response_model=CategoryOut, summary="Update a category")
def admin_update_category(category_id: UUID, payload: CategoryUpdate) -> CategoryOut:
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update.")

    supabase = get_supabase_admin()
    try:
        resp = supabase.table("categories").update(updates).eq("id", str(category_id)).execute()
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found.")
    return CategoryOut.model_validate(resp.data[0])


@router.delete("/categories/{category_id}", response_model=MessageResponse, summary="Delete a category")
def admin_delete_category(category_id: UUID) -> MessageResponse:
    supabase = get_supabase_admin()
    resp = supabase.table("categories").delete().eq("id", str(category_id)).execute()
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found.")
    return MessageResponse(message="Category deleted successfully.")


# --- Order Management ---

@router.get("/orders", response_model=OrderListOut, summary="View all customer orders")
def admin_list_orders(
    status_filter: Optional[OrderStatus] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=30, ge=1, le=100),
) -> OrderListOut:
    supabase = get_supabase_admin()
    query = supabase.table("orders").select("*", count="exact").order("created_at", desc=True)

    if status_filter:
        query = query.eq("status", status_filter.value)
    if search and search.strip():
        safe = search.strip().replace(",", " ").replace("(", " ").replace(")", " ")
        query = query.or_(
            f"order_number.ilike.%{safe}%,customer_name.ilike.%{safe}%,customer_email.ilike.%{safe}%"
        )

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


@router.patch("/orders/{order_id}/status", response_model=OrderOut, summary="Update order status")
def admin_update_order_status(
    order_id: UUID,
    payload: OrderStatusUpdateRequest,
) -> OrderOut:
    supabase = get_supabase_admin()
    return update_order_status(
        supabase,
        order_id=order_id,
        target_status=payload.status,
        cancellation_reason=payload.cancellation_reason,
    )


# --- Customer Management ---

@router.get("/customers", response_model=List[AdminCustomerOut], summary="List all customers and stats")
def admin_list_customers() -> List[AdminCustomerOut]:
    supabase = get_supabase_admin()
    profiles_resp = supabase.table("profiles").select("*").order("created_at", desc=True).execute()
    profiles = profiles_resp.data or []

    orders_resp = supabase.table("orders").select("user_id, status, total_amount, created_at").execute()
    stats = defaultdict(lambda: {"count": 0, "spent": Decimal("0.00"), "last": None})

    for order in orders_resp.data or []:
        uid = str(order["user_id"])
        stats[uid]["count"] += 1
        if order.get("status") != OrderStatus.CANCELLED.value:
            stats[uid]["spent"] = money(stats[uid]["spent"] + money(order.get("total_amount", 0)))
        dt = order.get("created_at")
        if dt and (stats[uid]["last"] is None or dt > stats[uid]["last"]):
            stats[uid]["last"] = dt

    result: List[AdminCustomerOut] = []
    for p in profiles:
        st = stats[str(p["id"])]
        result.append(
            AdminCustomerOut.model_validate(
                {
                    **p,
                    "order_count": st["count"],
                    "total_spent": float(st["spent"]),
                    "last_order_at": st["last"],
                }
            )
        )
    return result


@router.patch("/customers/{customer_id}", response_model=ProfileOut, summary="Toggle customer active status or role")
def admin_update_customer(
    customer_id: UUID,
    payload: AdminCustomerUpdate,
    admin_user: ProfileOut = Depends(require_admin),
) -> ProfileOut:
    updates = payload.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update.")
    if "role" in updates:
        updates["role"] = updates["role"].value

    # Prevent admin from accidentally locking themselves out
    if str(customer_id) == str(admin_user.id):
        if updates.get("is_active") is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own administrator account.",
            )
        if updates.get("role") == "customer":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot remove your own administrator role.",
            )

    supabase = get_supabase_admin()
    resp = supabase.table("profiles").update(updates).eq("id", str(customer_id)).execute()
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")
    return ProfileOut.model_validate(resp.data[0])
