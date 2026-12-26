"""Authentication and role-based authorization dependencies.

Every protected request validates the Bearer JWT via Supabase Auth and loads
the authoritative user role and active flag from public.profiles.
"""

import logging
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client

from app.database import get_supabase_admin, get_supabase_public
from app.models.enums import UserRole
from app.schemas.user import ProfileOut

logger = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)


def _fetch_profile(admin_client: Client, user_id: str, fallback_email: str, full_name: str) -> ProfileOut:
    resp = (
        admin_client.table("profiles")
        .select("*")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    if resp.data:
        profile = ProfileOut.model_validate(resp.data[0])
    else:
        # Defensive sync if profile trigger wasn't executed for a pre-existing auth user
        insert_resp = (
            admin_client.table("profiles")
            .insert(
                {
                    "id": user_id,
                    "email": fallback_email,
                    "full_name": full_name or fallback_email.split("@")[0],
                    "role": UserRole.CUSTOMER.value,
                }
            )
            .execute()
        )
        if not insert_resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Unable to load user profile.",
            )
        profile = ProfileOut.model_validate(insert_resp.data[0])

    if not profile.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Please contact support.",
        )
    return profile


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> ProfileOut:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    public_client = get_supabase_public()

    try:
        user_resp = public_client.auth.get_user(token)
        auth_user = getattr(user_resp, "user", None)
    except Exception as exc:
        logger.debug("JWT verification failed: %s", exc)
        auth_user = None

    if auth_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    metadata = getattr(auth_user, "user_metadata", None) or {}
    admin_client = get_supabase_admin()
    return _fetch_profile(
        admin_client=admin_client,
        user_id=str(auth_user.id),
        fallback_email=auth_user.email or "",
        full_name=metadata.get("full_name", ""),
    )


def require_admin(current_user: ProfileOut = Depends(get_current_user)) -> ProfileOut:
    if current_user.role != UserRole.ADMIN:
        logger.warning("Unauthorized admin access attempt by user %s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges are required to access this resource.",
        )
    return current_user
