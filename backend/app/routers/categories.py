"""Public food category browsing routes."""

from collections import Counter
from typing import List

from fastapi import APIRouter, HTTPException, status

from app.database import get_supabase_admin
from app.schemas.category import CategoryOut

router = APIRouter(prefix="/categories", tags=["Categories"])


@router.get("", response_model=List[CategoryOut], summary="List active food categories")
def list_categories() -> List[CategoryOut]:
    supabase = get_supabase_admin()
    cats_resp = (
        supabase.table("categories")
        .select("*")
        .eq("is_active", True)
        .order("display_order", desc=False)
        .order("name", desc=False)
        .execute()
    )
    categories = cats_resp.data or []

    prods_resp = (
        supabase.table("products")
        .select("category_id")
        .eq("is_available", True)
        .execute()
    )
    counts = Counter(
        str(p["category_id"]) for p in (prods_resp.data or []) if p.get("category_id")
    )

    result: List[CategoryOut] = []
    for cat in categories:
        cat_data = {**cat, "product_count": counts.get(str(cat["id"]), 0)}
        result.append(CategoryOut.model_validate(cat_data))
    return result


@router.get("/{slug}", response_model=CategoryOut, summary="Get category details by slug")
def get_category(slug: str) -> CategoryOut:
    supabase = get_supabase_admin()
    resp = (
        supabase.table("categories")
        .select("*")
        .eq("slug", slug)
        .eq("is_active", True)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found.")
    return CategoryOut.model_validate(resp.data[0])
