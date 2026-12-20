"""Database-backed shopping cart endpoints with server-side bill calculation."""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException

from backend.auth import calculate_bill, require_current_user
from backend.db import db_cursor, fetch_all, fetch_one
from backend.schemas import CartItemUpdateRequest, CartItemUpsertRequest

router = APIRouter(prefix="/api/cart", tags=["Cart"])


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower().strip()).strip("-")


def resolve_product(
    product_id: int | None = None,
    product_slug: str | None = None,
    product_name: str | None = None,
) -> dict:
    product = None
    if product_id is not None:
        product = fetch_one(
            "SELECT id, slug, name, unit, price, image_url, stock_qty FROM products WHERE id = %s AND is_active = 1",
            (product_id,),
        )
    elif product_slug:
        product = fetch_one(
            "SELECT id, slug, name, unit, price, image_url, stock_qty FROM products WHERE slug = %s AND is_active = 1",
            (product_slug.strip(),),
        )
    elif product_name:
        slug = _slugify(product_name)
        product = fetch_one(
            "SELECT id, slug, name, unit, price, image_url, stock_qty FROM products WHERE slug = %s OR LOWER(name) = LOWER(%s) LIMIT 1",
            (slug, product_name.strip()),
        )

    if not product:
        raise HTTPException(status_code=404, detail="Product not found in catalog")
    return product


def _build_cart_response(user_id: int) -> dict:
    items = fetch_all(
        """
        SELECT ci.product_id, p.slug, p.name, p.unit, p.price, p.image_url,
               ci.quantity, ROUND(p.price * ci.quantity, 2) AS line_total
        FROM cart_items ci
        JOIN products p ON p.id = ci.product_id
        WHERE ci.user_id = %s AND p.is_active = 1
        ORDER BY ci.added_at ASC
        """,
        (user_id,),
    )
    total_items = sum(int(i["quantity"]) for i in items)
    subtotal = sum(float(i["line_total"]) for i in items)
    bill = calculate_bill(subtotal)
    return {
        "total_items": total_items,
        "items": items,
        "bill": bill,
    }


@router.get("")
def get_cart(user: dict = Depends(require_current_user)) -> dict:
    return _build_cart_response(int(user["id"]))


@router.post("/items")
def add_cart_item(
    payload: CartItemUpsertRequest,
    user: dict = Depends(require_current_user),
) -> dict:
    product = resolve_product(payload.product_id, payload.product_slug, payload.product_name)
    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            INSERT INTO cart_items (user_id, product_id, quantity)
            VALUES (%s, %s, %s)
            AS new_row
            ON DUPLICATE KEY UPDATE quantity = cart_items.quantity + new_row.quantity
            """,
            (user["id"], product["id"], payload.quantity),
        )
    return _build_cart_response(int(user["id"]))


@router.patch("/items/{product_id}")
def update_cart_item(
    product_id: int,
    payload: CartItemUpdateRequest,
    user: dict = Depends(require_current_user),
) -> dict:
    with db_cursor(commit=True) as cur:
        if payload.quantity <= 0:
            cur.execute(
                "DELETE FROM cart_items WHERE user_id = %s AND product_id = %s",
                (user["id"], product_id),
            )
        else:
            cur.execute(
                """
                UPDATE cart_items
                SET quantity = %s
                WHERE user_id = %s AND product_id = %s
                """,
                (payload.quantity, user["id"], product_id),
            )
    return _build_cart_response(int(user["id"]))


@router.delete("/items/{product_id}")
def remove_cart_item(product_id: int, user: dict = Depends(require_current_user)) -> dict:
    with db_cursor(commit=True) as cur:
        cur.execute(
            "DELETE FROM cart_items WHERE user_id = %s AND product_id = %s",
            (user["id"], product_id),
        )
    return _build_cart_response(int(user["id"]))


@router.delete("")
def clear_cart(user: dict = Depends(require_current_user)) -> dict:
    with db_cursor(commit=True) as cur:
        cur.execute("DELETE FROM cart_items WHERE user_id = %s", (user["id"],))
    return _build_cart_response(int(user["id"]))
