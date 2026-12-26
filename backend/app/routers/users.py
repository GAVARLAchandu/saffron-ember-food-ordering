"""Customer profile and saved delivery address routes."""

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_supabase_admin
from app.dependencies.auth import get_current_user
from app.schemas.common import MessageResponse
from app.schemas.user import (
    AddressCreate,
    AddressOut,
    AddressUpdate,
    ProfileOut,
    ProfileUpdateRequest,
)

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=ProfileOut, summary="Get current user profile")
def read_profile(current_user: ProfileOut = Depends(get_current_user)) -> ProfileOut:
    return current_user


@router.patch("/me", response_model=ProfileOut, summary="Update current user profile")
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: ProfileOut = Depends(get_current_user),
) -> ProfileOut:
    updates = payload.model_dump(exclude_none=True)
    # Explicitly prevent role or active escalation even if body is tampered
    updates.pop("role", None)
    updates.pop("is_active", None)
    if not updates:
        return current_user

    supabase = get_supabase_admin()
    resp = (
        supabase.table("profiles")
        .update(updates)
        .eq("id", str(current_user.id))
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not found.",
        )
    return ProfileOut.model_validate(resp.data[0])


@router.get("/me/addresses", response_model=List[AddressOut], summary="List saved delivery addresses")
def list_addresses(current_user: ProfileOut = Depends(get_current_user)) -> List[AddressOut]:
    supabase = get_supabase_admin()
    resp = (
        supabase.table("addresses")
        .select("*")
        .eq("user_id", str(current_user.id))
        .order("is_default", desc=True)
        .order("created_at", desc=True)
        .execute()
    )
    return [AddressOut.model_validate(row) for row in (resp.data or [])]


@router.post(
    "/me/addresses",
    response_model=AddressOut,
    status_code=status.HTTP_201_CREATED,
    summary="Save a new delivery address",
)
def create_address(
    payload: AddressCreate,
    current_user: ProfileOut = Depends(get_current_user),
) -> AddressOut:
    supabase = get_supabase_admin()
    row = {**payload.model_dump(), "user_id": str(current_user.id)}
    resp = supabase.table("addresses").insert(row).execute()
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save delivery address.",
        )
    return AddressOut.model_validate(resp.data[0])


@router.patch(
    "/me/addresses/{address_id}",
    response_model=AddressOut,
    summary="Update a saved delivery address",
)
def update_address(
    address_id: UUID,
    payload: AddressUpdate,
    current_user: ProfileOut = Depends(get_current_user),
) -> AddressOut:
    updates = payload.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update.")

    supabase = get_supabase_admin()
    resp = (
        supabase.table("addresses")
        .update(updates)
        .eq("id", str(address_id))
        .eq("user_id", str(current_user.id))
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Address not found.")
    return AddressOut.model_validate(resp.data[0])


@router.delete(
    "/me/addresses/{address_id}",
    response_model=MessageResponse,
    summary="Delete a saved delivery address",
)
def delete_address(
    address_id: UUID,
    current_user: ProfileOut = Depends(get_current_user),
) -> MessageResponse:
    supabase = get_supabase_admin()
    resp = (
        supabase.table("addresses")
        .delete()
        .eq("id", str(address_id))
        .eq("user_id", str(current_user.id))
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Address not found.")
    return MessageResponse(message="Address removed.")
