"""Execute database/schema.sql, database/seed.sql, and database/analytics.sql against MySQL."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.config import settings

SQL_FILES = [
    ROOT / "database" / "schema.sql",
    ROOT / "database" / "seed.sql",
    ROOT / "database" / "analytics.sql",
]


def split_sql_statements(sql_text: str) -> list[str]:
    """Split SQL text into executable statements while ignoring comments and respecting quotes."""
    statements: list[str] = []
    buf: list[str] = []
    in_single = False
    in_double = False
    in_line_comment = False
    in_block_comment = False
    i = 0
    n = len(sql_text)

    while i < n:
        ch = sql_text[i]
        nxt = sql_text[i + 1] if i + 1 < n else ""

        if in_line_comment:
            if ch == "\n":
                in_line_comment = False
                buf.append(ch)
            i += 1
            continue

        if in_block_comment:
            if ch == "*" and nxt == "/":
                in_block_comment = False
                i += 2
            else:
                i += 1
            continue

        if not in_single and not in_double:
            if ch == "-" and nxt == "-":
                in_line_comment = True
                i += 2
                continue
            if ch == "/" and nxt == "*":
                in_block_comment = True
                i += 2
                continue

        if ch == "'" and not in_double:
            if in_single and nxt == "'":
                buf.append("''")
                i += 2
                continue
            if in_single and i > 0 and sql_text[i - 1] == "\\":
                buf.append(ch)
                i += 1
                continue
            in_single = not in_single
            buf.append(ch)
            i += 1
            continue

        if ch == '"' and not in_single:
            in_double = not in_double
            buf.append(ch)
            i += 1
            continue

        if ch == ";" and not in_single and not in_double:
            stmt = "".join(buf).strip()
            if stmt:
                statements.append(stmt)
            buf = []
            i += 1
            continue

        buf.append(ch)
        i += 1

    tail = "".join(buf).strip()
    if tail:
        statements.append(tail)
    return statements


def main() -> None:
    from backend.db import get_connection

    print(f"Connecting to MySQL at {settings.DB_HOST}:{settings.DB_PORT} as '{settings.DB_USER}'...")
    conn = get_connection(use_db=False)
    try:
        with conn.cursor() as cur:
            for sql_file in SQL_FILES:
                print(f"Running {sql_file.relative_to(ROOT)}...")
                text = sql_file.read_text(encoding="utf-8")
                stmts = split_sql_statements(text)
                for stmt in stmts:
                    cur.execute(stmt)
                conn.commit()
                print(f"  Executed {len(stmts)} statements.")
        print(f"Database '{settings.DB_NAME}' is ready!")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
