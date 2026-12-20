"""Delivery address endpoints for authenticated users."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from backend.auth import require_current_user
from backend.db import db_cursor, fetch_all, fetch_one
from backend.schemas import AddressCreateRequest

router = APIRouter(prefix="/api/addresses", tags=["Addresses"])


@router.get("")
def list_addresses(user: dict = Depends(require_current_user)) -> list[dict]:
    return fetch_all(
        """
        SELECT id, tag, flat_building, street_landmark, area_id, area_name,
               city, pincode, is_default, created_at, updated_at
        FROM addresses
        WHERE user_id = %s
        ORDER BY is_default DESC, updated_at DESC
        """,
        (user["id"],),
    )


@router.post("")
def create_address(
    payload: AddressCreateRequest,
    user: dict = Depends(require_current_user),
) -> dict:
    area = fetch_one(
        "SELECT id, area_name, city, pincode FROM service_areas WHERE area_name = %s",
        (payload.area_name,),
    )
    area_id = area["id"] if area else None
    city = area["city"] if area else payload.city
    pincode = payload.pincode.strip() or (area["pincode"] if area else "560038")

    with db_cursor(commit=True) as cur:
        if payload.is_default:
            cur.execute("UPDATE addresses SET is_default = 0 WHERE user_id = %s", (user["id"],))
        cur.execute(
            """
            INSERT INTO addresses
                (user_id, tag, flat_building, street_landmark, area_id, area_name, city, pincode, is_default)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                user["id"],
                payload.tag,
                payload.flat_building.strip(),
                (payload.street_landmark or "").strip(),
                area_id,
                payload.area_name.strip(),
                city,
                pincode,
                1 if payload.is_default else 0,
            ),
        )
        addr_id = cur.lastrowid

    created = fetch_one(
        """
        SELECT id, tag, flat_building, street_landmark, area_id, area_name,
               city, pincode, is_default, created_at, updated_at
        FROM addresses
        WHERE id = %s AND user_id = %s
        """,
        (addr_id, user["id"]),
    )
    return created or {}


@router.delete("/{address_id}")
def delete_address(address_id: int, user: dict = Depends(require_current_user)) -> dict:
    existing = fetch_one(
        "SELECT id FROM addresses WHERE id = %s AND user_id = %s",
        (address_id, user["id"]),
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Address not found")

    with db_cursor(commit=True) as cur:
        cur.execute("DELETE FROM addresses WHERE id = %s AND user_id = %s", (address_id, user["id"]))
    return {"message": "Address deleted", "id": address_id}
