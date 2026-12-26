"""Supabase client factory.

Uses lazy initialization so the FastAPI app can start cleanly, serve /health
and OpenAPI docs, and report clear configuration errors before credentials are set.
NEVER logs key values.
"""

from functools import lru_cache
import logging

from fastapi import HTTPException, status
from supabase import Client, create_client

from app.config import get_settings

logger = logging.getLogger(__name__)


def _ensure_supabase_configured(require_admin: bool = False) -> None:
    settings = get_settings()
    if require_admin and not settings.supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Supabase is not configured on the backend. Set SUPABASE_URL, "
                "SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SERVICE_ROLE_KEY in backend/.env."
            ),
        )
    if not require_admin and not settings.supabase_public_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Supabase public credentials are not configured on the backend. "
                "Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in backend/.env."
            ),
        )


def get_supabase_public() -> Client:
    """Fresh client using publishable (anon) key for isolated Auth operations.

    Returning a fresh client avoids cross-request session leakage inside
    gotrue when multiple users sign in concurrently.
    """
    _ensure_supabase_configured(require_admin=False)
    settings = get_settings()
    return create_client(settings.supabase_url, settings.supabase_publishable_key)


@lru_cache(maxsize=1)
def _build_admin_client(url: str, key: str) -> Client:
    logger.info("Initializing Supabase service-role client.")
    return create_client(url, key)


def get_supabase_admin() -> Client:
    """Privileged client initialized with service_role key (SERVER-SIDE ONLY)."""
    _ensure_supabase_configured(require_admin=True)
    settings = get_settings()
    return _build_admin_client(settings.supabase_url, settings.supabase_service_role_key)
