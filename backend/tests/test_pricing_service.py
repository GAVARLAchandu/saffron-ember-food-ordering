"""Unit tests for authoritative server-side pricing calculation."""

from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.schemas.order import CartItemInput
from app.services.pricing_service import (
    aggregate_cart_items,
    compute_quote_from_products,
)


def test_pricing_applies_delivery_fee_below_threshold(test_settings):
    pid = uuid4()
    products = {
        str(pid): {"id": str(pid), "name": "Paneer Tikka", "price": 299.00, "is_available": True}
    }
    quote = compute_quote_from_products({pid: 1}, products, test_settings)

    assert quote.subtotal == Decimal("299.00")
    assert quote.tax_amount == Decimal("14.95")
    assert quote.delivery_fee == Decimal("49.00")
    assert quote.amount_to_free_delivery == Decimal("200.00")
    assert quote.total_amount == Decimal("362.95")


def test_pricing_waives_delivery_fee_at_or_above_threshold(test_settings):
    pid = uuid4()
    products = {
        str(pid): {"id": str(pid), "name": "Butter Chicken", "price": 250.00, "is_available": True}
    }
    quote = compute_quote_from_products({pid: 2}, products, test_settings)

    assert quote.subtotal == Decimal("500.00")
    assert quote.tax_amount == Decimal("25.00")
    assert quote.delivery_fee == Decimal("0.00")
    assert quote.amount_to_free_delivery == Decimal("0.00")
    assert quote.total_amount == Decimal("525.00")


def test_aggregate_merges_duplicate_ids_and_enforces_max_qty():
    pid = uuid4()
    merged = aggregate_cart_items(
        [CartItemInput(product_id=pid, quantity=2), CartItemInput(product_id=pid, quantity=3)],
        max_qty=25,
    )
    assert merged == {pid: 5}

    with pytest.raises(HTTPException) as exc:
        aggregate_cart_items(
            [CartItemInput(product_id=pid, quantity=20), CartItemInput(product_id=pid, quantity=10)],
            max_qty=25,
        )
    assert exc.value.status_code == 400


def test_pricing_rejects_unavailable_and_missing_products(test_settings):
    pid = uuid4()
    with pytest.raises(HTTPException) as exc:
        compute_quote_from_products({pid: 1}, {}, test_settings)
    assert exc.value.status_code == 404

    with pytest.raises(HTTPException) as exc2:
        compute_quote_from_products(
            {pid: 1},
            {str(pid): {"id": str(pid), "name": "Sold Out", "price": 199.0, "is_available": False}},
            test_settings,
        )
    assert exc2.value.status_code == 400
