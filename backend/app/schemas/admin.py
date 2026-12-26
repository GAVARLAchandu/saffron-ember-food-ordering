"""Admin dashboard overview and sales report schemas."""

from decimal import Decimal
from typing import Dict, List
from pydantic import BaseModel


class DashboardOverviewOut(BaseModel):
    total_orders: int
    pending_orders: int
    active_orders: int
    delivered_orders: int
    cancelled_orders: int
    total_revenue: Decimal
    average_order_value: Decimal
    total_customers: int
    total_products: int
    available_products: int
    total_categories: int
    orders_by_status: Dict[str, int]
    currency_code: str
    currency_symbol: str


class RevenuePointOut(BaseModel):
    date: str
    orders: int
    revenue: Decimal


class TopProductOut(BaseModel):
    product_name: str
    units_sold: int
    revenue: Decimal


class SalesReportOut(BaseModel):
    days: int
    currency_code: str
    currency_symbol: str
    total_orders: int
    delivered_orders: int
    cancelled_orders: int
    gross_revenue: Decimal
    average_order_value: Decimal
    revenue_series: List[RevenuePointOut]
    status_breakdown: Dict[str, int]
    top_products: List[TopProductOut]
