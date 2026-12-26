"""Unit tests for payment providers and order status transitions."""

from decimal import Decimal
import pytest
from fastapi import HTTPException

from app.models.enums import OrderStatus, PaymentMethod, PaymentStatus, can_transition_status
from app.services.payment_service import get_payment_provider


def test_cod_payment_provider_initializes_pending():
    provider = get_payment_provider(PaymentMethod.COD)
    result = provider.initialize_payment(
        amount=Decimal("499.00"),
        currency_code="INR",
        order_ref="SE-2026-001001",
        customer_email="test@example.com",
    )
    assert result.payment_method == PaymentMethod.COD
    assert result.payment_status == PaymentStatus.PENDING
    assert result.payment_reference == "COD-SE-2026-001001"


def test_online_payment_is_not_faked():
    with pytest.raises(HTTPException) as exc:
        get_payment_provider(PaymentMethod.ONLINE)
    assert exc.value.status_code == 501


def test_order_status_transition_rules():
    assert can_transition_status(OrderStatus.PENDING, OrderStatus.CONFIRMED)
    assert can_transition_status(OrderStatus.CONFIRMED, OrderStatus.PREPARING)
    assert can_transition_status(OrderStatus.PREPARING, OrderStatus.OUT_FOR_DELIVERY)
    assert can_transition_status(OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED)
    assert can_transition_status(OrderStatus.PENDING, OrderStatus.CANCELLED)

    # Terminal states cannot transition
    assert not can_transition_status(OrderStatus.DELIVERED, OrderStatus.CANCELLED)
    assert not can_transition_status(OrderStatus.DELIVERED, OrderStatus.PENDING)
    assert not can_transition_status(OrderStatus.CANCELLED, OrderStatus.CONFIRMED)
