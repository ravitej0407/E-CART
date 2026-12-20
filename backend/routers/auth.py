"""Phone + OTP authentication endpoints backed by MySQL."""

from __future__ import annotations

import random
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException, status

from backend.auth import create_session, extract_bearer_token, require_current_user, revoke_session
from backend.config import settings
from backend.db import execute, fetch_one
from backend.schemas import OTPRequest, OTPVerifyRequest

router = APIRouter(prefix="/api/auth", tags=["Auth"])


@router.post("/request-otp")
def request_otp(payload: OTPRequest) -> dict:
    # Always generate a fresh random 4-digit OTP and invalidate previous unused OTPs for this phone.
    code = f"{random.randint(1000, 9999)}"
    expires_at = datetime.utcnow() + timedelta(minutes=settings.OTP_EXPIRE_MINUTES)

    execute("UPDATE otp_codes SET is_used = 1 WHERE phone = %s AND is_used = 0", (payload.phone,))
    execute(
        """
        INSERT INTO otp_codes (phone, code, expires_at, is_used)
        VALUES (%s, %s, %s, 0)
        """,
        (payload.phone, code, expires_at),
    )

    response: dict = {
        "message": f"OTP generated for +91 {payload.phone}",
        "phone": payload.phone,
        "expires_in_seconds": settings.OTP_EXPIRE_MINUTES * 60,
    }
    if settings.DEMO_OTP_MODE:
        response["demo_otp"] = code
    return response


@router.post("/verify-otp")
def verify_otp(payload: OTPVerifyRequest) -> dict:
    otp_row = fetch_one(
        """
        SELECT id, phone, code, expires_at, is_used
        FROM otp_codes
        WHERE phone = %s AND is_used = 0
        ORDER BY created_at DESC, id DESC
        LIMIT 1
        """,
        (payload.phone,),
    )

    if not otp_row:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active OTP found for this phone number. Please request a new OTP.",
        )

    if otp_row["expires_at"] < datetime.utcnow():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP has expired. Please request a new OTP.",
        )

    if otp_row["code"] != payload.otp.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP wrong",
        )

    execute("UPDATE otp_codes SET is_used = 1 WHERE id = %s", (otp_row["id"],))

    user = fetch_one(
        "SELECT id, phone, full_name, email, created_at FROM users WHERE phone = %s",
        (payload.phone,),
    )
    clean_name = (payload.name or "").strip()

    if not user:
        final_name = clean_name or "Zepto Shopper"
        user_id = execute(
            "INSERT INTO users (phone, full_name) VALUES (%s, %s)",
            (payload.phone, final_name),
        )
        user = fetch_one(
            "SELECT id, phone, full_name, email, created_at FROM users WHERE id = %s",
            (user_id,),
        )
    elif clean_name and clean_name != user["full_name"]:
        execute(
            "UPDATE users SET full_name = %s WHERE id = %s",
            (clean_name, user["id"]),
        )
        user["full_name"] = clean_name

    token, expires_at = create_session(int(user["id"]))

    return {
        "token": token,
        "expires_at": expires_at.isoformat() + "Z",
        "user": {
            "id": user["id"],
            "phone": user["phone"],
            "name": user["full_name"],
            "email": user["email"],
        },
    }


@router.get("/me")
def get_me(user: dict = Depends(require_current_user)) -> dict:
    return {
        "id": user["id"],
        "phone": user["phone"],
        "name": user["full_name"],
        "email": user["email"],
    }


@router.post("/logout")
def logout(authorization: str | None = Header(default=None)) -> dict:
    token = extract_bearer_token(authorization)
    if token:
        revoke_session(token)
    return {"message": "Logged out successfully"}
