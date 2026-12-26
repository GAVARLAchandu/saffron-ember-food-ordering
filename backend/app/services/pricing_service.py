"""Authoritative server-side cart pricing service.

Never trust prices, taxes, delivery fees, or totals submitted by the client.
All amounts are calculated using Decimal with ROUND_HALF_UP precision.
"""

from collections import OrderedDict
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List
from uuid import UUID

from fastapi import HTTPException, status
from supabase import Client

from app.config import Settings, get_settings
from app.schemas.order import CartItemInput, OrderQuoteOut, PricedItemOut

TWO_PLACES = Decimal("0.01")


def money(value: Decimal | int | float | str) -> Decimal:
    return Decimal(str(value)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def aggregate_cart_items(items: List[CartItemInput], max_qty: int) -> Dict[UUID, int]:
    """Combine duplicate product_id entries and enforce quantity bounds."""
    if not items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cart cannot be empty.",
        )

    aggregated: "OrderedDict[UUID, int]" = OrderedDict()
    for item in items:
        if item.quantity <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Item quantity must be at least 1.",
            )
        new_qty = aggregated.get(item.product_id, 0) + item.quantity
        if new_qty > max_qty:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Maximum quantity per dish is {max_qty}.",
            )
        aggregated[item.product_id] = new_qty
    return dict(aggregated)


def compute_quote_from_products(
    aggregated_qty: Dict[UUID, int],
    products_by_id: Dict[str, dict],
    settings: Settings,
) -> OrderQuoteOut:
    """Pure calculation function (easily unit-tested without database I/O)."""
    priced_items: List[PricedItemOut] = []
    subtotal = Decimal("0.00")

    for product_id, qty in aggregated_qty.items():
        product = products_by_id.get(str(product_id))
        if not product:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product '{product_id}' was not found.",
            )
        if not product.get("is_available", False):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"'{product.get('name', 'Item')}' is currently unavailable.",
            )

        unit_price = money(product["price"])
        if unit_price <= Decimal("0.00"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Product '{product.get('name', 'Item')}' has an invalid price.",
            )

        line_total = money(unit_price * qty)
        subtotal = money(subtotal + line_total)

        priced_items.append(
            PricedItemOut(
                product_id=product_id,
                product_name=product["name"],
                product_image_url=product.get("image_url"),
                unit_price=unit_price,
                quantity=qty,
                line_total=line_total,
            )
        )

    tax_rate = Decimal(str(settings.tax_rate))
    tax_amount = money(subtotal * tax_rate)

    threshold = money(settings.free_delivery_threshold)
    base_delivery = money(settings.delivery_fee)

    if subtotal >= threshold or subtotal == Decimal("0.00"):
        delivery_fee = Decimal("0.00")
        amount_to_free = Decimal("0.00")
    else:
        delivery_fee = base_delivery
        amount_to_free = money(threshold - subtotal)

    discount_amount = Decimal("0.00")
    total_amount = money(subtotal + tax_amount + delivery_fee - discount_amount)

    return OrderQuoteOut(
        items=priced_items,
        currency_code=settings.currency_code,
        currency_symbol=settings.currency_symbol,
        subtotal=subtotal,
        tax_rate=tax_rate,
        tax_amount=tax_amount,
        delivery_fee=delivery_fee,
        free_delivery_threshold=threshold,
        amount_to_free_delivery=amount_to_free,
        discount_amount=discount_amount,
        total_amount=total_amount,
    )


def calculate_order_quote(
    supabase: Client,
    items: List[CartItemInput],
    settings: Settings | None = None,
) -> OrderQuoteOut:
    """Fetch authoritative live product records from Supabase and calculate quote."""
    cfg = settings or get_settings()
    aggregated = aggregate_cart_items(items, cfg.max_item_quantity)
    id_strings = [str(pid) for pid in aggregated.keys()]

    response = (
        supabase.table("products")
        .select("id, name, price, image_url, is_available")
        .in_("id", id_strings)
        .execute()
    )
    rows = response.data or []
    products_by_id = {str(row["id"]): row for row in rows}

    return compute_quote_from_products(aggregated, products_by_id, cfg)
