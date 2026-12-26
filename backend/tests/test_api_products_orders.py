"""End-to-end API tests using fake Supabase client."""

from decimal import Decimal

from app.dependencies.auth import get_current_user
from app.main import app
from app.routers import admin as admin_router
from app.routers import cart as cart_router
from app.routers import categories as categories_router
from app.routers import orders as orders_router
from app.routers import products as products_router


def _patch_supabase(monkeypatch, fake_supabase):
    for mod in (admin_router, cart_router, categories_router, orders_router, products_router):
        monkeypatch.setattr(mod, "get_supabase_admin", lambda: fake_supabase)


def test_products_categories_and_quote_flow(client, monkeypatch, fake_supabase, sample_ids):
    _patch_supabase(monkeypatch, fake_supabase)

    cats = client.get("/api/v1/categories")
    assert cats.status_code == 200
    assert cats.json()[0]["product_count"] == 2  # only available products counted

    prods = client.get("/api/v1/products?is_vegetarian=true")
    assert prods.status_code == 200
    assert prods.json()["total"] == 1
    assert prods.json()["items"][0]["name"] == "Truffle Garlic Butter Naan"

    # Quote with 1 Butter Chicken (429) + 1 Naan (129) = 558 (>= 499 free delivery!)
    quote_res = client.post(
        "/api/v1/cart/quote",
        json={
            "items": [
                {"product_id": str(sample_ids["prod_butter_chicken"]), "quantity": 1},
                {"product_id": str(sample_ids["prod_naan"]), "quantity": 1},
            ]
        },
    )
    assert quote_res.status_code == 200
    quote = quote_res.json()
    assert Decimal(str(quote["subtotal"])) == Decimal("558.00")
    assert Decimal(str(quote["tax_amount"])) == Decimal("27.90")
    assert Decimal(str(quote["delivery_fee"])) == Decimal("0.00")
    assert Decimal(str(quote["total_amount"])) == Decimal("585.90")


def test_order_creation_ignores_tampered_price_and_enforces_ownership(
    client,
    monkeypatch,
    fake_supabase,
    sample_ids,
    customer_profile,
    other_customer_profile,
    admin_profile,
):
    _patch_supabase(monkeypatch, fake_supabase)
    app.dependency_overrides[get_current_user] = lambda: customer_profile

    create_res = client.post(
        "/api/v1/orders",
        json={
            "items": [{"product_id": str(sample_ids["prod_butter_chicken"]), "quantity": 1}],
            "customer_name": "Aarav Customer",
            "customer_email": "customer@example.com",
            "customer_phone": "+919876543210",
            "delivery_address": {
                "street_line1": "Flat 402, MG Road",
                "city": "Bengaluru",
                "state": "Karnataka",
                "postal_code": "560038",
            },
            "special_instructions": "Extra chutney",
            "payment_method": "COD",
            # Attempted client-side tampering — must be ignored!
            "total_amount": 1.00,
            "subtotal": 1.00,
            "delivery_fee": 0.00,
        },
    )
    assert create_res.status_code == 201
    order = create_res.json()
    order_id = order["id"]
    assert order["order_number"].startswith("SE-")
    # Authoritative math: 429 + 21.45 tax + 49 delivery = 499.45
    assert Decimal(str(order["subtotal"])) == Decimal("429.00")
    assert Decimal(str(order["tax_amount"])) == Decimal("21.45")
    assert Decimal(str(order["delivery_fee"])) == Decimal("49.00")
    assert Decimal(str(order["total_amount"])) == Decimal("499.45")
    assert order["payment_status"] == "Pending"

    # Another customer cannot read this order
    app.dependency_overrides[get_current_user] = lambda: other_customer_profile
    forbidden = client.get(f"/api/v1/orders/{order_id}")
    assert forbidden.status_code == 403

    # Admin updates status through lifecycle -> Delivered marks COD as Paid
    app.dependency_overrides[get_current_user] = lambda: admin_profile
    assert client.patch(f"/api/v1/admin/orders/{order_id}/status", json={"status": "Confirmed"}).status_code == 200
    assert client.patch(f"/api/v1/admin/orders/{order_id}/status", json={"status": "Preparing"}).status_code == 200
    assert client.patch(f"/api/v1/admin/orders/{order_id}/status", json={"status": "Out for Delivery"}).status_code == 200
    delivered = client.patch(f"/api/v1/admin/orders/{order_id}/status", json={"status": "Delivered"})
    assert delivered.status_code == 200
    assert delivered.json()["payment_status"] == "Paid"

    # Admin dashboard reflects live totals
    dash = client.get("/api/v1/admin/dashboard")
    assert dash.status_code == 200
    assert dash.json()["total_orders"] == 1
    assert dash.json()["delivered_orders"] == 1
    assert Decimal(str(dash.json()["total_revenue"])) == Decimal("499.45")

    # Sales report works
    report = client.get("/api/v1/admin/reports/sales?days=7")
    assert report.status_code == 200
    assert report.json()["top_products"][0]["product_name"] == "Saffron Butter Chicken"


def test_customer_cannot_order_online_payment_yet(client, monkeypatch, fake_supabase, sample_ids, customer_profile):
    _patch_supabase(monkeypatch, fake_supabase)
    app.dependency_overrides[get_current_user] = lambda: customer_profile

    res = client.post(
        "/api/v1/orders",
        json={
            "items": [{"product_id": str(sample_ids["prod_naan"]), "quantity": 1}],
            "customer_name": "Aarav Customer",
            "customer_email": "customer@example.com",
            "customer_phone": "+919876543210",
            "delivery_address": {
                "street_line1": "Flat 402, MG Road",
                "city": "Bengaluru",
                "state": "Karnataka",
                "postal_code": "560038",
            },
            "payment_method": "Online",
        },
    )
    assert res.status_code == 501
