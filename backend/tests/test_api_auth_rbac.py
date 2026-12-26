"""Tests for health check, Swagger docs, authentication, and RBAC guards."""

from app.dependencies.auth import get_current_user
from app.main import app


def test_health_and_docs_endpoints(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "supabase_configured" in body

    docs = client.get("/openapi.json")
    assert docs.status_code == 200
    paths = docs.json()["paths"]
    assert "/api/v1/products" in paths
    assert "/api/v1/orders" in paths
    assert "/api/v1/admin/dashboard" in paths


def test_unauthenticated_requests_rejected(client):
    assert client.get("/api/v1/users/me").status_code == 401
    assert client.get("/api/v1/orders/my").status_code == 401
    assert client.get("/api/v1/admin/dashboard").status_code == 401
    assert client.post("/api/v1/admin/categories", json={"name": "Test"}).status_code == 401


def test_customer_cannot_access_admin_endpoints(client, customer_profile):
    app.dependency_overrides[get_current_user] = lambda: customer_profile

    assert client.get("/api/v1/admin/dashboard").status_code == 403
    assert client.get("/api/v1/admin/orders").status_code == 403
    assert client.get("/api/v1/admin/customers").status_code == 403
    assert client.post("/api/v1/admin/categories", json={"name": "Hack"}).status_code == 403
