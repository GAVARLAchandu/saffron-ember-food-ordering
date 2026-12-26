"""Shared pytest fixtures and an in-memory fake Supabase client."""

from copy import deepcopy
from datetime import datetime, timezone
from decimal import Decimal
import sys
from pathlib import Path
from typing import Any, Dict, List
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import Settings
from app.main import app
from app.models.enums import UserRole
from app.schemas.user import ProfileOut


class FakeResult:
    def __init__(self, data: List[dict], count: int | None = None):
        self.data = data
        self.count = count if count is not None else len(data)


class FakeTableQuery:
    def __init__(self, store: Dict[str, List[dict]], table_name: str):
        self.store = store
        self.table_name = table_name
        self._op = "select"
        self._payload = None
        self._filters = []
        self._or_expr = None
        self._limit = None
        self._range = None
        self._orders = []
        self._count_mode = None

    def select(self, cols: str = "*", count: str | None = None):
        self._op = "select"
        self._count_mode = count
        return self

    def insert(self, payload: Any):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload: dict):
        self._op = "update"
        self._payload = payload
        return self

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, col: str, val: Any):
        self._filters.append(lambda r: str(r.get(col)) == str(val))
        return self

    def in_(self, col: str, vals: List[Any]):
        str_vals = {str(v) for v in vals}
        self._filters.append(lambda r: str(r.get(col)) in str_vals)
        return self

    def gte(self, col: str, val: Any):
        self._filters.append(lambda r: r.get(col) is not None and r.get(col) >= val)
        return self

    def lte(self, col: str, val: Any):
        self._filters.append(lambda r: r.get(col) is not None and r.get(col) <= val)
        return self

    def or_(self, expr: str):
        self._or_expr = expr
        return self

    def order(self, col: str, desc: bool = False):
        self._orders.append((col, desc))
        return self

    def limit(self, n: int):
        self._limit = n
        return self

    def range(self, start: int, end: int):
        self._range = (start, end)
        return self

    def _matches(self, row: dict) -> bool:
        if not all(fn(row) for fn in self._filters):
            return False
        if self._or_expr:
            parts = self._or_expr.split(",")
            matched = False
            for part in parts:
                tokens = part.split(".ilike.")
                if len(tokens) == 2:
                    col, pattern = tokens
                    needle = pattern.strip("%").lower()
                    if needle in str(row.get(col, "")).lower():
                        matched = True
                        break
            if not matched:
                return False
        return True

    def execute(self) -> FakeResult:
        rows = self.store.setdefault(self.table_name, [])
        now = datetime.now(timezone.utc).isoformat()

        if self._op == "insert":
            batch = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for raw in batch:
                row = deepcopy(raw)
                row.setdefault("id", str(uuid4()))
                row.setdefault("created_at", now)
                row.setdefault("updated_at", now)
                if self.table_name == "orders" and "order_number" not in row:
                    seq = len(rows) + 1001
                    row["order_number"] = f"SE-2026-{seq:06d}"
                rows.append(row)
                inserted.append(deepcopy(row))
            return FakeResult(inserted)

        matched = [r for r in rows if self._matches(r)]

        if self._op == "update":
            updated = []
            for r in matched:
                r.update(deepcopy(self._payload))
                r["updated_at"] = now
                updated.append(deepcopy(r))
            return FakeResult(updated)

        if self._op == "delete":
            ids = {r["id"] for r in matched}
            self.store[self.table_name] = [r for r in rows if r["id"] not in ids]
            return FakeResult([deepcopy(r) for r in matched])

        # select
        total = len(matched)
        result = [deepcopy(r) for r in matched]
        for col, desc in reversed(self._orders):
            result.sort(key=lambda r: (r.get(col) is None, r.get(col)), reverse=desc)
        if self._range is not None:
            start, end = self._range
            result = result[start : end + 1]
        if self._limit is not None:
            result = result[: self._limit]
        return FakeResult(result, count=total)


class FakeSupabaseClient:
    def __init__(self, initial_data: Dict[str, List[dict]] | None = None):
        self.store: Dict[str, List[dict]] = deepcopy(initial_data or {})

    def table(self, name: str) -> FakeTableQuery:
        return FakeTableQuery(self.store, name)


@pytest.fixture
def test_settings() -> Settings:
    return Settings(
        app_name="Saffron & Ember API Test",
        app_env="test",
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="test-pub-key",
        supabase_service_role_key="test-srv-key",
        tax_rate=Decimal("0.05"),
        delivery_fee=Decimal("49.00"),
        free_delivery_threshold=Decimal("499.00"),
        max_item_quantity=25,
    )


@pytest.fixture
def sample_ids() -> dict:
    return {
        "cat_curries": UUID("11111111-1111-1111-1111-111111111111"),
        "prod_butter_chicken": UUID("22222222-2222-2222-2222-222222222222"),
        "prod_naan": UUID("33333333-3333-3333-3333-333333333333"),
        "prod_sold_out": UUID("44444444-4444-4444-4444-444444444444"),
        "user_customer": UUID("55555555-5555-5555-5555-555555555555"),
        "user_other": UUID("66666666-6666-6666-6666-666666666666"),
        "user_admin": UUID("77777777-7777-7777-7777-777777777777"),
    }


@pytest.fixture
def fake_supabase(sample_ids) -> FakeSupabaseClient:
    return FakeSupabaseClient(
        {
            "profiles": [
                {
                    "id": str(sample_ids["user_customer"]),
                    "email": "customer@example.com",
                    "full_name": "Aarav Customer",
                    "phone": "+919876543210",
                    "role": "customer",
                    "is_active": True,
                },
                {
                    "id": str(sample_ids["user_other"]),
                    "email": "other@example.com",
                    "full_name": "Priya Other",
                    "phone": "+919876500000",
                    "role": "customer",
                    "is_active": True,
                },
                {
                    "id": str(sample_ids["user_admin"]),
                    "email": "admin@example.com",
                    "full_name": "Chef Admin",
                    "phone": "+919876599999",
                    "role": "admin",
                    "is_active": True,
                },
            ],
            "categories": [
                {
                    "id": str(sample_ids["cat_curries"]),
                    "name": "Signature Curries",
                    "slug": "signature-curries",
                    "description": "Slow-simmered dishes",
                    "display_order": 1,
                    "is_active": True,
                }
            ],
            "products": [
                {
                    "id": str(sample_ids["prod_butter_chicken"]),
                    "category_id": str(sample_ids["cat_curries"]),
                    "name": "Saffron Butter Chicken",
                    "slug": "saffron-butter-chicken",
                    "description": "Fire-roasted chicken in silky tomato saffron gravy.",
                    "price": 429.00,
                    "is_vegetarian": False,
                    "is_spicy": False,
                    "spice_level": 1,
                    "prep_time_minutes": 22,
                    "is_featured": True,
                    "is_available": True,
                },
                {
                    "id": str(sample_ids["prod_naan"]),
                    "category_id": str(sample_ids["cat_curries"]),
                    "name": "Truffle Garlic Butter Naan",
                    "slug": "truffle-garlic-butter-naan",
                    "description": "Blistered sourdough flatbread brushed with roasted garlic butter.",
                    "price": 129.00,
                    "is_vegetarian": True,
                    "is_spicy": False,
                    "spice_level": 0,
                    "prep_time_minutes": 10,
                    "is_featured": False,
                    "is_available": True,
                },
                {
                    "id": str(sample_ids["prod_sold_out"]),
                    "category_id": str(sample_ids["cat_curries"]),
                    "name": "Seasonal Lamb Shank",
                    "slug": "seasonal-lamb-shank",
                    "description": "Braised slowly until fork tender with saffron jus.",
                    "price": 699.00,
                    "is_vegetarian": False,
                    "is_spicy": True,
                    "spice_level": 2,
                    "prep_time_minutes": 35,
                    "is_featured": False,
                    "is_available": False,
                },
            ],
            "orders": [],
            "order_items": [],
            "addresses": [],
        }
    )


@pytest.fixture
def customer_profile(sample_ids) -> ProfileOut:
    return ProfileOut(
        id=sample_ids["user_customer"],
        email="customer@example.com",
        full_name="Aarav Customer",
        phone="+919876543210",
        role=UserRole.CUSTOMER,
        is_active=True,
    )


@pytest.fixture
def other_customer_profile(sample_ids) -> ProfileOut:
    return ProfileOut(
        id=sample_ids["user_other"],
        email="other@example.com",
        full_name="Priya Other",
        phone="+919876500000",
        role=UserRole.CUSTOMER,
        is_active=True,
    )


@pytest.fixture
def admin_profile(sample_ids) -> ProfileOut:
    return ProfileOut(
        id=sample_ids["user_admin"],
        email="admin@example.com",
        full_name="Chef Admin",
        phone="+919876599999",
        role=UserRole.ADMIN,
        is_active=True,
    )


@pytest.fixture
def client():
    app.dependency_overrides.clear()
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
