"""Authentication routes powered by Supabase Auth."""

import logging

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_supabase_admin, get_supabase_public
from app.dependencies.auth import _fetch_profile, get_current_user
from app.schemas.auth import (
    AuthSessionOut,
    LoginRequest,
    RefreshTokenRequest,
    RegisterRequest,
)
from app.schemas.common import MessageResponse
from app.schemas.user import ProfileOut

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=AuthSessionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new customer account",
)
def register(payload: RegisterRequest) -> AuthSessionOut:
    public_client = get_supabase_public()
    admin_client = get_supabase_admin()

    try:
        res = public_client.auth.sign_up(
            {
                "email": str(payload.email),
                "password": payload.password,
                "options": {
                    "data": {
                        "full_name": payload.full_name,
                        "phone": payload.phone,
                    }
                },
            }
        )
    except Exception as exc:
        msg = str(exc)
        logger.warning("Registration error for %s: %s", payload.email, msg)
        if "already registered" in msg.lower() or "already exists" in msg.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email address already exists.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Registration failed: {msg}",
        ) from exc

    auth_user = getattr(res, "user", None)
    session = getattr(res, "session", None)
    if auth_user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not create account. Please try again.",
        )

    # Supabase Auth returns a user with empty identities[] (no error) when an
    # email is already registered (email enumeration protection). Return a clean
    # 409 Conflict instead of attempting a duplicate profile insert.
    identities = getattr(auth_user, "identities", None)
    if identities is not None and len(identities) == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists. Please sign in instead.",
        )

    # Ensure profile exists with full_name & phone even if trigger lagged
    try:
        profile = _fetch_profile(
            admin_client=admin_client,
            user_id=str(auth_user.id),
            fallback_email=str(payload.email),
            full_name=payload.full_name,
        )
    except Exception as exc:
        msg = str(exc).lower()
        if "profiles_email_key" in msg or "23505" in msg or "duplicate key" in msg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email address already exists. Please sign in instead.",
            ) from exc
        raise
    if payload.phone and not profile.phone:
        updated = (
            admin_client.table("profiles")
            .update({"phone": payload.phone, "full_name": payload.full_name})
            .eq("id", str(profile.id))
            .execute()
        )
        if updated.data:
            profile = ProfileOut.model_validate(updated.data[0])

    requires_confirmation = session is None
    return AuthSessionOut(
        access_token=session.access_token if session else None,
        refresh_token=session.refresh_token if session else None,
        expires_in=session.expires_in if session else None,
        requires_email_confirmation=requires_confirmation,
        message=(
            "Account created! Please check your email to confirm your address before signing in."
            if requires_confirmation
            else "Account created successfully."
        ),
        user=profile,
    )


@router.post("/login", response_model=AuthSessionOut, summary="Sign in with email and password")
def login(payload: LoginRequest) -> AuthSessionOut:
    public_client = get_supabase_public()
    admin_client = get_supabase_admin()

    try:
        res = public_client.auth.sign_in_with_password(
            {"email": str(payload.email), "password": payload.password}
        )
    except Exception as exc:
        msg = str(exc)
        logger.info("Failed login attempt for %s", payload.email)
        if "confirm" in msg.lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Please verify your email address before signing in.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        ) from exc

    session = getattr(res, "session", None)
    auth_user = getattr(res, "user", None)
    if session is None or auth_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    metadata = getattr(auth_user, "user_metadata", None) or {}
    profile = _fetch_profile(
        admin_client=admin_client,
        user_id=str(auth_user.id),
        fallback_email=auth_user.email or str(payload.email),
        full_name=metadata.get("full_name", ""),
    )

    return AuthSessionOut(
        access_token=session.access_token,
        refresh_token=session.refresh_token,
        expires_in=session.expires_in,
        requires_email_confirmation=False,
        message="Signed in successfully.",
        user=profile,
    )


@router.post("/refresh", response_model=AuthSessionOut, summary="Refresh an expired access token")
def refresh_token(payload: RefreshTokenRequest) -> AuthSessionOut:
    public_client = get_supabase_public()
    admin_client = get_supabase_admin()

    try:
        res = public_client.auth.refresh_session(payload.refresh_token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is invalid or expired. Please sign in again.",
        ) from exc

    session = getattr(res, "session", None)
    auth_user = getattr(res, "user", None)
    if session is None or auth_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unable to refresh session.",
        )

    profile = _fetch_profile(
        admin_client=admin_client,
        user_id=str(auth_user.id),
        fallback_email=auth_user.email or "",
        full_name="",
    )

    return AuthSessionOut(
        access_token=session.access_token,
        refresh_token=session.refresh_token,
        expires_in=session.expires_in,
        user=profile,
    )


@router.get("/me", response_model=ProfileOut, summary="Get authenticated user profile")
def get_me(current_user: ProfileOut = Depends(get_current_user)) -> ProfileOut:
    return current_user


@router.post("/logout", response_model=MessageResponse, summary="Sign out current session")
def logout() -> MessageResponse:
    # Clients discard their JWT locally; Supabase sessions expire automatically.
    return MessageResponse(message="Signed out successfully.")
