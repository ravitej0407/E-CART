"""Catalog endpoints: categories, sections, products, search, and service areas."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from backend.db import fetch_all, fetch_one

router = APIRouter(prefix="/api", tags=["Catalog"])


@router.get("/categories")
def list_categories() -> list[dict]:
    return fetch_all(
        """
        SELECT c.id, c.slug, c.name, c.page_file, c.icon_class, c.display_order,
               COUNT(DISTINCT psi.product_id) AS product_count
        FROM categories c
        LEFT JOIN page_section_items psi ON psi.category_id = c.id
        GROUP BY c.id, c.slug, c.name, c.page_file, c.icon_class, c.display_order
        ORDER BY c.display_order ASC
        """
    )


@router.get("/sections")
def list_sections(category: str | None = Query(default=None)) -> list[dict]:
    if category:
        return fetch_all(
            """
            SELECT DISTINCT s.id, s.slug, s.title, c.slug AS category_slug, s.display_order
            FROM sections s
            JOIN page_section_items psi ON psi.section_id = s.id
            JOIN categories pc ON pc.id = psi.category_id
            JOIN categories c ON c.id = s.category_id
            WHERE pc.slug = %s
            ORDER BY s.display_order ASC, s.title ASC
            """,
            (category,),
        )
    return fetch_all(
        """
        SELECT s.id, s.slug, s.title, c.slug AS category_slug, s.display_order
        FROM sections s
        JOIN categories c ON c.id = s.category_id
        ORDER BY c.display_order ASC, s.display_order ASC
        """
    )


@router.get("/products")
def list_products(
    q: str | None = Query(default=None, description="Search term for name or description"),
    category: str | None = Query(default=None, description="Category slug (e.g. fresh, cafe, home)"),
    section: str | None = Query(default=None, description="Section slug"),
    min_price: float | None = Query(default=None, ge=0),
    max_price: float | None = Query(default=None, ge=0),
    limit: int = Query(default=100, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
) -> dict:
    conditions = ["p.is_active = 1"]
    params: list = []

    if q and q.strip():
        like = f"%{q.strip()}%"
        conditions.append("(p.name LIKE %s OR p.description LIKE %s)")
        params.extend([like, like])

    if category and category.strip():
        conditions.append(
            """
            EXISTS (
                SELECT 1
                FROM page_section_items psi
                JOIN categories pc ON pc.id = psi.category_id
                WHERE psi.product_id = p.id AND pc.slug = %s
            )
            """
        )
        params.append(category.strip())

    if section and section.strip():
        conditions.append("s.slug = %s")
        params.append(section.strip())

    if min_price is not None:
        conditions.append("p.price >= %s")
        params.append(min_price)

    if max_price is not None:
        conditions.append("p.price <= %s")
        params.append(max_price)

    where_sql = " AND ".join(conditions)

    count_row = fetch_one(
        f"""
        SELECT COUNT(*) AS total
        FROM products p
        JOIN sections s ON s.id = p.primary_section_id
        WHERE {where_sql}
        """,
        params,
    )
    total = int(count_row["total"]) if count_row else 0

    rows = fetch_all(
        f"""
        SELECT p.id, p.slug, p.name, p.description, p.unit, p.price,
               p.image_url, p.stock_qty, s.slug AS section_slug, s.title AS section_title,
               c.slug AS category_slug, c.name AS category_name
        FROM products p
        JOIN sections s ON s.id = p.primary_section_id
        JOIN categories c ON c.id = s.category_id
        WHERE {where_sql}
        ORDER BY p.name ASC
        LIMIT %s OFFSET %s
        """,
        [*params, limit, offset],
    )
    return {"total": total, "limit": limit, "offset": offset, "items": rows}


@router.get("/products/{product_id}")
def get_product(product_id: int) -> dict:
    product = fetch_one(
        """
        SELECT p.id, p.slug, p.name, p.description, p.unit, p.price,
               p.image_url, p.stock_qty, p.is_active,
               s.slug AS section_slug, s.title AS section_title,
               c.slug AS category_slug, c.name AS category_name
        FROM products p
        JOIN sections s ON s.id = p.primary_section_id
        JOIN categories c ON c.id = s.category_id
        WHERE p.id = %s
        """,
        (product_id,),
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


@router.get("/pages/{category_slug}")
def get_page_catalog(category_slug: str) -> dict:
    """Return ordered sections and products for one storefront page."""
    category = fetch_one(
        "SELECT id, slug, name, page_file, icon_class FROM categories WHERE slug = %s",
        (category_slug,),
    )
    if not category:
        raise HTTPException(status_code=404, detail="Category page not found")

    rows = fetch_all(
        """
        SELECT s.id AS section_id, s.slug AS section_slug, s.title AS section_title,
               p.id, p.slug, p.name, p.description, p.unit, p.price,
               p.image_url, p.stock_qty, psi.sort_order
        FROM page_section_items psi
        JOIN sections s ON s.id = psi.section_id
        JOIN products p ON p.id = psi.product_id
        WHERE psi.category_id = %s AND p.is_active = 1
        ORDER BY s.display_order ASC, s.id ASC, psi.sort_order ASC
        """,
        (category["id"],),
    )

    grouped: dict[str, dict] = {}
    for row in rows:
        sec_slug = row["section_slug"]
        if sec_slug not in grouped:
            grouped[sec_slug] = {
                "id": row["section_id"],
                "slug": sec_slug,
                "title": row["section_title"],
                "products": [],
            }
        grouped[sec_slug]["products"].append(
            {
                "id": row["id"],
                "slug": row["slug"],
                "name": row["name"],
                "description": row["description"],
                "unit": row["unit"],
                "price": row["price"],
                "image_url": row["image_url"],
                "stock_qty": row["stock_qty"],
            }
        )

    return {"category": category, "sections": list(grouped.values())}


@router.get("/service-areas")
def list_service_areas() -> list[dict]:
    return fetch_all(
        """
        SELECT id, area_name, city, pincode, delivery_eta_mins, is_serviceable
        FROM service_areas
        WHERE is_serviceable = 1
        ORDER BY area_name ASC
        """
    )
