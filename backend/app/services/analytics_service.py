"""Admin dashboard overview and sales analytics service."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Dict, List

from supabase import Client

from app.config import Settings, get_settings
from app.models.enums import OrderStatus
from app.schemas.admin import (
    DashboardOverviewOut,
    RevenuePointOut,
    SalesReportOut,
    TopProductOut,
)
from app.services.pricing_service import money


def get_dashboard_overview(
    supabase: Client,
    settings: Settings | None = None,
) -> DashboardOverviewOut:
    cfg = settings or get_settings()

    orders_resp = supabase.table("orders").select("status, total_amount").execute()
    orders = orders_resp.data or []

    status_counts: Counter[str] = Counter({s.value: 0 for s in OrderStatus})
    total_revenue = Decimal("0.00")
    revenue_orders = 0

    for order in orders:
        st = order.get("status", OrderStatus.PENDING.value)
        status_counts[st] += 1
        if st != OrderStatus.CANCELLED.value:
            total_revenue = money(total_revenue + money(order.get("total_amount", 0)))
            revenue_orders += 1

    total_orders = len(orders)
    avg_value = money(total_revenue / revenue_orders) if revenue_orders > 0 else Decimal("0.00")

    active_orders = (
        status_counts[OrderStatus.PENDING.value]
        + status_counts[OrderStatus.CONFIRMED.value]
        + status_counts[OrderStatus.PREPARING.value]
        + status_counts[OrderStatus.OUT_FOR_DELIVERY.value]
    )

    customers_resp = (
        supabase.table("profiles").select("id", count="exact").eq("role", "customer").execute()
    )
    total_customers = (
        customers_resp.count
        if customers_resp.count is not None
        else len(customers_resp.data or [])
    )

    products_resp = supabase.table("products").select("id, is_available").execute()
    products = products_resp.data or []
    total_products = len(products)
    available_products = sum(1 for p in products if p.get("is_available"))

    categories_resp = supabase.table("categories").select("id", count="exact").execute()
    total_categories = (
        categories_resp.count
        if categories_resp.count is not None
        else len(categories_resp.data or [])
    )

    return DashboardOverviewOut(
        total_orders=total_orders,
        pending_orders=status_counts[OrderStatus.PENDING.value],
        active_orders=active_orders,
        delivered_orders=status_counts[OrderStatus.DELIVERED.value],
        cancelled_orders=status_counts[OrderStatus.CANCELLED.value],
        total_revenue=total_revenue,
        average_order_value=avg_value,
        total_customers=total_customers,
        total_products=total_products,
        available_products=available_products,
        total_categories=total_categories,
        orders_by_status=dict(status_counts),
        currency_code=cfg.currency_code,
        currency_symbol=cfg.currency_symbol,
    )


def get_sales_report(
    supabase: Client,
    days: int = 30,
    settings: Settings | None = None,
) -> SalesReportOut:
    cfg = settings or get_settings()
    now = datetime.now(timezone.utc)
    start = (now - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)

    orders_resp = (
        supabase.table("orders")
        .select("id, status, total_amount, created_at")
        .gte("created_at", start.isoformat())
        .order("created_at", desc=False)
        .execute()
    )
    orders = orders_resp.data or []

    daily_map: Dict[str, dict] = {}
    for offset in range(days):
        day_str = (start + timedelta(days=offset)).strftime("%Y-%m-%d")
        daily_map[day_str] = {"orders": 0, "revenue": Decimal("0.00")}

    status_counts: Counter[str] = Counter({s.value: 0 for s in OrderStatus})
    gross_revenue = Decimal("0.00")
    valid_order_ids: List[str] = []

    for order in orders:
        st = order.get("status", OrderStatus.PENDING.value)
        status_counts[st] += 1
        raw_dt = str(order.get("created_at", ""))[:10]
        amt = money(order.get("total_amount", 0))

        if raw_dt in daily_map:
            daily_map[raw_dt]["orders"] += 1
            if st != OrderStatus.CANCELLED.value:
                daily_map[raw_dt]["revenue"] = money(daily_map[raw_dt]["revenue"] + amt)

        if st != OrderStatus.CANCELLED.value:
            gross_revenue = money(gross_revenue + amt)
            valid_order_ids.append(str(order["id"]))

    product_totals: Dict[str, dict] = defaultdict(
        lambda: {"units_sold": 0, "revenue": Decimal("0.00")}
    )
    if valid_order_ids:
        items_resp = (
            supabase.table("order_items")
            .select("product_name, quantity, line_total")
            .in_("order_id", valid_order_ids)
            .execute()
        )
        for item in items_resp.data or []:
            name = item.get("product_name", "Unknown Dish")
            product_totals[name]["units_sold"] += int(item.get("quantity", 0))
            product_totals[name]["revenue"] = money(
                product_totals[name]["revenue"] + money(item.get("line_total", 0))
            )

    top_products = [
        TopProductOut(
            product_name=name,
            units_sold=stats["units_sold"],
            revenue=stats["revenue"],
        )
        for name, stats in sorted(
            product_totals.items(),
            key=lambda kv: kv[1]["revenue"],
            reverse=True,
        )[:8]
    ]

    valid_count = len(valid_order_ids)
    avg_order_value = money(gross_revenue / valid_count) if valid_count > 0 else Decimal("0.00")

    revenue_series = [
        RevenuePointOut(date=day, orders=vals["orders"], revenue=vals["revenue"])
        for day, vals in sorted(daily_map.items())
    ]

    return SalesReportOut(
        days=days,
        currency_code=cfg.currency_code,
        currency_symbol=cfg.currency_symbol,
        total_orders=len(orders),
        delivered_orders=status_counts[OrderStatus.DELIVERED.value],
        cancelled_orders=status_counts[OrderStatus.CANCELLED.value],
        gross_revenue=gross_revenue,
        average_order_value=avg_order_value,
        revenue_series=revenue_series,
        status_breakdown=dict(status_counts),
        top_products=top_products,
    )
