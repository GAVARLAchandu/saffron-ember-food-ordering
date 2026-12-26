"""Public food product listing, search, filter, and detail routes."""

import math
from typing import Dict, Optional
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from app.database import get_supabase_admin
from app.schemas.product import ProductCategorySummary, ProductListOut, ProductOut

router = APIRouter(prefix="/products", tags=["Products"])


def _attach_categories(supabase, products: list) -> list[ProductOut]:
    if not products:
        return []
    cats_resp = supabase.table("categories").select("id, name, slug").execute()
    cat_map: Dict[str, dict] = {str(c["id"]): c for c in (cats_resp.data or [])}

    results = []
    for prod in products:
        cat_id = prod.get("category_id")
        cat_summary = (
            ProductCategorySummary.model_validate(cat_map[str(cat_id)])
            if cat_id and str(cat_id) in cat_map
            else None
        )
        results.append(ProductOut.model_validate({**prod, "category": cat_summary}))
    return results


@router.get("", response_model=ProductListOut, summary="Search and filter menu products")
def list_products(
    search: Optional[str] = Query(default=None, max_length=100),
    category: Optional[str] = Query(default=None, description="Category slug or UUID"),
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    is_vegetarian: Optional[bool] = Query(default=None),
    is_spicy: Optional[bool] = Query(default=None),
    is_featured: Optional[bool] = Query(default=None),
    sort: str = Query(
        default="featured",
        pattern="^(featured|price_asc|price_desc|name_asc|newest)$",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, ge=1, le=100),
) -> ProductListOut:
    supabase = get_supabase_admin()
    query = supabase.table("products").select("*", count="exact").eq("is_available", True)

    if category:
        cat_value = category.strip()
        try:
            UUID(cat_value)
            query = query.eq("category_id", cat_value)
        except ValueError:
            cat_resp = (
                supabase.table("categories")
                .select("id")
                .eq("slug", cat_value)
                .limit(1)
                .execute()
            )
            if not cat_resp.data:
                return ProductListOut(
                    items=[], total=0, page=page, page_size=page_size, total_pages=0
                )
            query = query.eq("category_id", str(cat_resp.data[0]["id"]))

    if min_price is not None:
        query = query.gte("price", min_price)
    if max_price is not None:
        query = query.lte("price", max_price)
    if is_vegetarian is not None:
        query = query.eq("is_vegetarian", is_vegetarian)
    if is_spicy is not None:
        query = query.eq("is_spicy", is_spicy)
    if is_featured is not None:
        query = query.eq("is_featured", is_featured)
    if search and search.strip():
        safe = search.strip().replace(",", " ").replace("(", " ").replace(")", " ")
        query = query.or_(f"name.ilike.%{safe}%,description.ilike.%{safe}%")

    if sort == "price_asc":
        query = query.order("price", desc=False)
    elif sort == "price_desc":
        query = query.order("price", desc=True)
    elif sort == "name_asc":
        query = query.order("name", desc=False)
    elif sort == "newest":
        query = query.order("created_at", desc=True)
    else:
        query = query.order("is_featured", desc=True).order("name", desc=False)

    start = (page - 1) * page_size
    end = start + page_size - 1
    resp = query.range(start, end).execute()

    rows = resp.data or []
    total = resp.count if resp.count is not None else len(rows)
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    return ProductListOut(
        items=_attach_categories(supabase, rows),
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/{product_id_or_slug}", response_model=ProductOut, summary="Get single product details")
def get_product(product_id_or_slug: str) -> ProductOut:
    supabase = get_supabase_admin()
    query = supabase.table("products").select("*")
    try:
        UUID(product_id_or_slug)
        resp = query.eq("id", product_id_or_slug).limit(1).execute()
    except ValueError:
        resp = query.eq("slug", product_id_or_slug).limit(1).execute()

    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    return _attach_categories(supabase, resp.data)[0]
