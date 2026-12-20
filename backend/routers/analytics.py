"""Analytics endpoints powered by MySQL views defined in database/analytics.sql."""

from __future__ import annotations

from fastapi import APIRouter, Query

from backend.db import fetch_all, fetch_one

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get("/summary")
def get_summary() -> dict:
    row = fetch_one("SELECT * FROM v_analytics_summary")
    return row or {
        "total_orders": 0,
        "total_revenue": 0.0,
        "avg_order_value": 0.0,
        "cancelled_orders": 0,
        "total_units_sold": 0,
        "total_users": 0,
        "active_products": 0,
        "serviceable_areas": 0,
    }


@router.get("/revenue-daily")
def get_daily_revenue(days: int = Query(default=30, ge=1, le=365)) -> list[dict]:
    return fetch_all(
        """
        SELECT order_date, order_count, items_subtotal, fees_collected, total_revenue, avg_order_value
        FROM v_revenue_daily
        ORDER BY order_date DESC
        LIMIT %s
        """,
        (days,),
    )


@router.get("/top-products")
def get_top_products(limit: int = Query(default=10, ge=1, le=100)) -> list[dict]:
    return fetch_all(
        """
        SELECT product_id, product_name, unit, category_slug, category_name,
               section_title, units_sold, total_revenue, order_count, current_stock
        FROM v_top_products
        LIMIT %s
        """,
        (limit,),
    )


@router.get("/category-breakdown")
def get_category_breakdown() -> list[dict]:
    return fetch_all(
        """
        SELECT category_id, category_slug, category_name, product_count,
               units_sold, total_revenue, revenue_share_pct
        FROM v_category_breakdown
        """
    )


@router.get("/area-demand")
def get_area_demand() -> list[dict]:
    return fetch_all(
        """
        SELECT area_name, order_count, unique_customers, total_revenue, avg_order_value
        FROM v_area_demand
        """
    )
