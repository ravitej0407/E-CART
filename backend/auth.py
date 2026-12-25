"""Session token authentication helpers backed by MySQL `user_sessions`."""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta
from typing import Any

from fastapi import Header, HTTPException, status

from backend.config import settings
from backend.db import execute, fetch_one


def create_session(user_id: int) -> tuple[str, datetime]:
    token = secrets.token_hex(32)
    expires_at = datetime.utcnow() + timedelta(days=settings.SESSION_EXPIRE_DAYS)
    execute(
        """
        INSERT INTO user_sessions (user_id, token, expires_at)
        VALUES (%s, %s, %s)
        """,
        (user_id, token, expires_at),
    )
    return token, expires_at


def revoke_session(token: str) -> None:
    execute("DELETE FROM user_sessions WHERE token = %s", (token,))


def extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


def get_optional_user(authorization: str | None = Header(default=None)) -> dict[str, Any] | None:
    token = extract_bearer_token(authorization)
    if not token:
        return None
    return fetch_one(
        """
        SELECT u.id, u.phone, u.full_name, u.email, u.created_at, s.token, s.expires_at
        FROM user_sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = %s AND s.expires_at > UTC_TIMESTAMP()
        """,
        (token,),
    )


def require_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    user = get_optional_user(authorization)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in via OTP.",
        )
    return user


def calculate_bill(subtotal: float) -> dict[str, float]:
    """Server-side pricing rules matching the eCart storefront."""
    clean_sub = round(max(subtotal, 0.0), 2)
    if clean_sub == 0:
        return {"subtotal": 0.0, "delivery_fee": 0.0, "handling_fee": 0.0, "grand_total": 0.0}
    delivery_fee = 0.0 if clean_sub > settings.FREE_DELIVERY_THRESHOLD else settings.DELIVERY_FEE
    handling_fee = settings.HANDLING_FEE
    grand_total = round(clean_sub + delivery_fee + handling_fee, 2)
    return {
        "subtotal": clean_sub,
        "delivery_fee": round(delivery_fee, 2),
        "handling_fee": round(handling_fee, 2),
        "grand_total": grand_total,
    }
