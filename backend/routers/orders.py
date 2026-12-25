"""Order checkout, history, and status endpoints."""

from __future__ import annotations

import secrets
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException

from backend.auth import calculate_bill, require_current_user
from backend.db import db_cursor, fetch_all, fetch_one
from backend.routers.cart import resolve_product
from backend.schemas import CheckoutRequest, OrderStatusUpdateRequest

router = APIRouter(prefix="/api/orders", tags=["Orders"])


def _generate_order_number() -> str:
    stamp = datetime.utcnow().strftime("%Y%m%d%H%M")
    suffix = secrets.token_hex(2).upper()
    return f"ECART-{stamp}-{suffix}"


@router.post("/checkout")
def checkout(
    payload: CheckoutRequest,
    user: dict = Depends(require_current_user),
) -> dict:
    user_id = int(user["id"])

    # Determine items: either explicit payload.items or persisted DB cart_items
    resolved_items: list[tuple[dict, int]] = []
    if payload.items:
        for item in payload.items:
            prod = resolve_product(item.product_id, item.product_slug, item.product_name)
            resolved_items.append((prod, item.quantity))
    else:
        cart_rows = fetch_all(
            """
            SELECT p.id, p.slug, p.name, p.unit, p.price, p.image_url, p.stock_qty, ci.quantity
            FROM cart_items ci
            JOIN products p ON p.id = ci.product_id
            WHERE ci.user_id = %s AND p.is_active = 1
            """,
            (user_id,),
        )
        for row in cart_rows:
            resolved_items.append((row, int(row["quantity"])))

    if not resolved_items:
        raise HTTPException(status_code=400, detail="Your cart is empty.")

    # Resolve delivery address snapshot
    address_id = payload.address_id
    address_snapshot = (payload.delivery_address_snapshot or "").strip()
    area_name = (payload.delivery_area_name or "").strip()

    if address_id:
        addr = fetch_one(
            """
            SELECT id, tag, flat_building, street_landmark, area_name, city, pincode
            FROM addresses
            WHERE id = %s AND user_id = %s
            """,
            (address_id, user_id),
        )
        if not addr:
            raise HTTPException(status_code=404, detail="Selected address not found")
        street = f", {addr['street_landmark']}" if addr.get("street_landmark") else ""
        address_snapshot = (
            f"{addr['tag']} - {addr['flat_building']}{street}, "
            f"{addr['area_name']}, {addr['city']} {addr['pincode']}"
        )
        area_name = addr["area_name"]
    elif not address_snapshot:
        default_addr = fetch_one(
            """
            SELECT id, tag, flat_building, street_landmark, area_name, city, pincode
            FROM addresses
            WHERE user_id = %s
            ORDER BY is_default DESC, updated_at DESC
            LIMIT 1
            """,
            (user_id,),
        )
        if default_addr:
            address_id = default_addr["id"]
            street = f", {default_addr['street_landmark']}" if default_addr.get("street_landmark") else ""
            address_snapshot = (
                f"{default_addr['tag']} - {default_addr['flat_building']}{street}, "
                f"{default_addr['area_name']}, {default_addr['city']} {default_addr['pincode']}"
            )
            area_name = default_addr["area_name"]
        else:
            address_snapshot = "Indiranagar, Bengaluru 560038"
            area_name = area_name or "Indiranagar"

    if not area_name:
        area_name = "Indiranagar"

    subtotal = round(sum(float(prod["price"]) * qty for prod, qty in resolved_items), 2)
    bill = calculate_bill(subtotal)
    order_number = _generate_order_number()

    with db_cursor(commit=True) as cur:
        cur.execute(
            """
            INSERT INTO orders (
                order_number, user_id, address_id, delivery_address_snapshot, delivery_area_name,
                subtotal, delivery_fee, handling_fee, grand_total, status, payment_method
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'placed', %s)
            """,
            (
                order_number,
                user_id,
                address_id,
                address_snapshot,
                area_name,
                bill["subtotal"],
                bill["delivery_fee"],
                bill["handling_fee"],
                bill["grand_total"],
                payload.payment_method,
            ),
        )
        order_id = cur.lastrowid

        for prod, qty in resolved_items:
            unit_price = float(prod["price"])
            line_total = round(unit_price * qty, 2)
            cur.execute(
                """
                INSERT INTO order_items (
                    order_id, product_id, product_name_snapshot, unit_snapshot,
                    image_url_snapshot, unit_price, quantity, line_total
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    order_id,
                    prod["id"],
                    prod["name"],
                    prod.get("unit") or "",
                    prod.get("image_url") or "",
                    unit_price,
                    qty,
                    line_total,
                ),
            )

        # Clear persisted cart after order creation
        cur.execute("DELETE FROM cart_items WHERE user_id = %s", (user_id,))

    return get_order_detail(order_id, user)


@router.get("")
def list_orders(user: dict = Depends(require_current_user)) -> list[dict]:
    orders = fetch_all(
        """
        SELECT o.id, o.order_number, o.delivery_address_snapshot, o.delivery_area_name,
               o.subtotal, o.delivery_fee, o.handling_fee, o.grand_total,
               o.status, o.payment_method, o.created_at,
               (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
        FROM orders o
        WHERE o.user_id = %s
        ORDER BY o.created_at DESC, o.id DESC
        """,
        (user["id"],),
    )
    return orders


@router.get("/{order_id}")
def get_order_detail(order_id: int, user: dict = Depends(require_current_user)) -> dict:
    order = fetch_one(
        """
        SELECT id, order_number, user_id, address_id, delivery_address_snapshot,
               delivery_area_name, subtotal, delivery_fee, handling_fee, grand_total,
               status, payment_method, created_at, updated_at
        FROM orders
        WHERE id = %s AND user_id = %s
        """,
        (order_id, user["id"]),
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    items = fetch_all(
        """
        SELECT id, product_id, product_name_snapshot AS name, unit_snapshot AS unit,
               image_url_snapshot AS image_url, unit_price, quantity, line_total
        FROM order_items
        WHERE order_id = %s
        ORDER BY id ASC
        """,
        (order_id,),
    )
    order["items"] = items
    return order


@router.patch("/{order_id}/status")
def update_order_status(
    order_id: int,
    payload: OrderStatusUpdateRequest,
    user: dict = Depends(require_current_user),
) -> dict:
    existing = fetch_one(
        "SELECT id FROM orders WHERE id = %s AND user_id = %s",
        (order_id, user["id"]),
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Order not found")

    with db_cursor(commit=True) as cur:
        cur.execute(
            "UPDATE orders SET status = %s WHERE id = %s AND user_id = %s",
            (payload.status, order_id, user["id"]),
        )
    return get_order_detail(order_id, user)
