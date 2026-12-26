"""Extensible payment architecture.

Initially implements Cash on Delivery (COD) only. Online payment gateways
(such as Razorpay or Stripe) can be plugged in later by subclassing
PaymentProvider and registering them in PAYMENT_PROVIDERS.

Never simulates a successful online payment.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from decimal import Decimal
from typing import Dict, Optional

from fastapi import HTTPException, status

from app.models.enums import PaymentMethod, PaymentStatus


@dataclass
class PaymentResult:
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    payment_reference: Optional[str] = None


class PaymentProvider(ABC):
    method: PaymentMethod

    @abstractmethod
    def initialize_payment(
        self,
        amount: Decimal,
        currency_code: str,
        order_ref: str,
        customer_email: str,
    ) -> PaymentResult:
        """Initialize a payment for an order."""


class CashOnDeliveryProvider(PaymentProvider):
    method = PaymentMethod.COD

    def initialize_payment(
        self,
        amount: Decimal,
        currency_code: str,
        order_ref: str,
        customer_email: str,
    ) -> PaymentResult:
        return PaymentResult(
            payment_method=PaymentMethod.COD,
            payment_status=PaymentStatus.PENDING,
            payment_reference=f"COD-{order_ref}",
        )


PAYMENT_PROVIDERS: Dict[PaymentMethod, PaymentProvider] = {
    PaymentMethod.COD: CashOnDeliveryProvider(),
}


def get_payment_provider(method: PaymentMethod) -> PaymentProvider:
    provider = PAYMENT_PROVIDERS.get(method)
    if provider is None:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=(
                f"Payment method '{method.value}' is not enabled yet. "
                "Please select Cash on Delivery (COD). Online gateway integration "
                "is architected in app/services/payment_service.py."
            ),
        )
    return provider
