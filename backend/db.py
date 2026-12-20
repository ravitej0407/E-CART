"""MySQL raw SQL helper layer using PyMySQL with parameterized queries."""

from __future__ import annotations

from contextlib import contextmanager
from decimal import Decimal
from typing import Any, Iterator

import pymysql
from pymysql.cursors import DictCursor

from backend.config import settings


def get_connection(use_db: bool = True) -> pymysql.connections.Connection:
    """Open a new MySQL connection configured with DictCursor and utf8mb4."""
    params: dict[str, Any] = {
        "host": settings.DB_HOST,
        "port": settings.DB_PORT,
        "user": settings.DB_USER,
        "password": settings.DB_PASSWORD,
        "charset": "utf8mb4",
        "cursorclass": DictCursor,
        "autocommit": False,
        "connect_timeout": 5,
    }
    if use_db:
        params["database"] = settings.DB_NAME
    return pymysql.connect(**params)


@contextmanager
def db_cursor(commit: bool = False) -> Iterator[DictCursor]:
    """Yield a MySQL DictCursor, committing on success when requested."""
    conn = get_connection(use_db=True)
    try:
        with conn.cursor() as cursor:
            yield cursor
        if commit:
            conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def serialize_row(row: dict[str, Any]) -> dict[str, Any]:
    """Convert Decimal values to float for clean JSON responses."""
    out: dict[str, Any] = {}
    for key, value in row.items():
        if isinstance(value, Decimal):
            out[key] = float(value)
        else:
            out[key] = value
    return out


def fetch_all(sql: str, params: tuple[Any, ...] | list[Any] = ()) -> list[dict[str, Any]]:
    with db_cursor(commit=False) as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()
    return [serialize_row(r) for r in rows]


def fetch_one(sql: str, params: tuple[Any, ...] | list[Any] = ()) -> dict[str, Any] | None:
    with db_cursor(commit=False) as cur:
        cur.execute(sql, params)
        row = cur.fetchone()
    return serialize_row(row) if row else None


def execute(sql: str, params: tuple[Any, ...] | list[Any] = ()) -> int:
    """Execute INSERT/UPDATE/DELETE and return lastrowid."""
    with db_cursor(commit=True) as cur:
        cur.execute(sql, params)
        return cur.lastrowid


def check_health() -> tuple[bool, str | None]:
    """Ping MySQL and return (ok, error_message)."""
    try:
        row = fetch_one("SELECT 1 AS ok")
        return (bool(row and row.get("ok") == 1), None)
    except Exception as exc:
        return (False, str(exc))
