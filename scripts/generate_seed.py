"""Extract catalog data from the static HTML pages into database/seed.sql."""

from __future__ import annotations

import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT / "database" / "seed.sql"

CATEGORIES = [
    ("all", "All Essentials", "index.html", "bi bi-bag-heart", 1),
    ("cafe", "Cafe", "cafe.html", "bi bi-cup-hot", 2),
    ("home", "Home", "home.html", "bi bi-house-door", 3),
    ("toys", "Toys", "toys.html", "bi bi-controller", 4),
    ("fresh", "Fresh", "fresh.html", "bi bi-apple", 5),
    ("electronics", "Electronics", "electronics.html", "bi bi-headphones", 6),
    ("mobiles", "Mobiles", "mobiles.html", "bi bi-phone", 7),
    ("beauty", "Beauty", "beauty.html", "bi bi-stars", 8),
    ("fashion", "Fashion", "fashion.html", "bi bi-shirt", 9),
]

PINCODES = {
    "Indiranagar": "560038",
    "Koramangala": "560034",
    "HSR Layout": "560102",
    "Whitefield": "560066",
    "Electronic City": "560100",
    "Bellandur": "560103",
    "Marathahalli": "560037",
    "BTM Layout": "560076",
    "Jayanagar": "560011",
    "JP Nagar": "560078",
    "Malleshwaram": "560003",
    "Rajajinagar": "560010",
    "Hebbal": "560024",
    "MG Road": "560001",
    "Yelahanka": "560064",
}


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_header = False
        self.in_h1 = False
        self.h1_text = ""
        self.in_card = False
        self.card_div_depth = 0
        self.current_section = ""
        self.current_tag = None
        self.current_class = ""
        self.buf = ""
        self.card_data: dict[str, str] = {}
        self.sections: list[str] = []
        self.products: list[dict[str, str]] = []
        self.in_area_select = False
        self.current_area_val: str | None = None
        self.areas: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        d = {k: (v or "") for k, v in attrs}
        cls_list = d.get("class", "").split()

        if tag == "select" and d.get("id") == "locAreaSelect":
            self.in_area_select = True
        if self.in_area_select and tag == "option":
            self.current_area_val = d.get("value", "").strip()

        if tag == "div" and "laundry-header" in cls_list:
            self.in_header = True
        if self.in_header and tag == "h1":
            self.in_h1 = True
            self.h1_text = ""

        if tag == "div" and "card" in cls_list:
            self.in_card = True
            self.card_div_depth = 1
            self.card_data = {
                "section": self.current_section,
                "img": "",
                "name": "",
                "desc": "",
                "unit": "",
                "price": "",
            }
        elif self.in_card and tag == "div":
            self.card_div_depth += 1

        if self.in_card:
            self.current_tag = tag
            self.current_class = d.get("class", "")
            if tag == "img":
                self.card_data["img"] = d.get("src", "").strip()
            if tag in ("h3", "p", "span"):
                self.buf = ""

    def handle_endtag(self, tag: str) -> None:
        if self.in_area_select and tag == "option":
            if self.current_area_val and self.current_area_val not in self.areas:
                self.areas.append(self.current_area_val)
            self.current_area_val = None
        if self.in_area_select and tag == "select":
            self.in_area_select = False

        if self.in_h1 and tag == "h1":
            self.in_h1 = False
            self.current_section = self.h1_text.strip()
            if self.current_section and self.current_section not in self.sections:
                self.sections.append(self.current_section)
            self.in_header = False

        if self.in_card:
            if tag == "h3":
                self.card_data["name"] = " ".join(self.buf.split())
            elif tag == "p":
                if "desc" in self.current_class.split():
                    self.card_data["desc"] = " ".join(self.buf.split())
                else:
                    self.card_data["unit"] = " ".join(self.buf.split())
            elif tag == "span":
                self.card_data["price"] = " ".join(self.buf.split())
            if tag == "div":
                self.card_div_depth -= 1
                if self.card_div_depth == 0:
                    self.in_card = False
                    if self.card_data["name"]:
                        self.products.append(self.card_data)
            self.current_tag = None
            self.current_class = ""

    def handle_data(self, data: str) -> None:
        if self.in_h1:
            self.h1_text += data
        if self.in_card and self.current_tag in ("h3", "p", "span"):
            self.buf += data


def slugify(text: str) -> str:
    slug = text.lower().strip()
    slug = re.sub(r"[^a-z0-9]+", "-", slug)
    return slug.strip("-")


def sql_str(value: str | None) -> str:
    if value is None:
        return "NULL"
    escaped = value.replace("\\", "\\\\").replace("'", "''")
    return f"'{escaped}'"


def parse_price(raw: str) -> float:
    cleaned = re.sub(r"[^0-9.]", "", raw)
    return float(cleaned) if cleaned else 99.0


def main() -> None:
    # Process specific category pages BEFORE "all" (index.html) so primary categories
    # are owned by their dedicated page (e.g., Ariel Matic -> home -> Laundry Care).
    ordered_categories = [c for c in CATEGORIES if c[0] != "all"] + [
        c for c in CATEGORIES if c[0] == "all"
    ]

    sections_map: dict[str, tuple[str, str, int]] = {}  # sec_slug -> (title, cat_slug, order)
    products_map: dict[str, dict] = {}  # prod_slug -> data
    page_section_items: list[tuple[str, str, str, int]] = []  # (cat_slug, sec_slug, prod_slug, sort_order)
    areas: list[str] = []

    sec_order_by_cat: dict[str, int] = {}

    for cat_slug, _cat_name, page_file, _icon, _disp in ordered_categories:
        html_path = ROOT / page_file
        parser = PageParser()
        parser.feed(html_path.read_text(encoding="utf-8"))

        if not areas and parser.areas:
            areas = parser.areas

        for sec_title in parser.sections:
            sec_slug = slugify(sec_title)
            if sec_slug not in sections_map:
                next_ord = sec_order_by_cat.get(cat_slug, 0) + 1
                sec_order_by_cat[cat_slug] = next_ord
                sections_map[sec_slug] = (sec_title, cat_slug, next_ord)

        sort_counter: dict[str, int] = {}
        for prod in parser.products:
            sec_slug = slugify(prod["section"])
            prod_slug = slugify(prod["name"])
            price = parse_price(prod["price"])

            if prod_slug not in products_map:
                products_map[prod_slug] = {
                    "slug": prod_slug,
                    "name": prod["name"],
                    "desc": prod["desc"],
                    "unit": prod["unit"],
                    "price": price,
                    "img": prod["img"] or "i/1.png",
                    "primary_section_slug": sec_slug,
                }

            sort_counter[sec_slug] = sort_counter.get(sec_slug, 0) + 1
            page_section_items.append((cat_slug, sec_slug, prod_slug, sort_counter[sec_slug]))

    lines: list[str] = [
        "-- =============================================================================",
        "-- Zepto Clone - Seed Data (Auto-generated by scripts/generate_seed.py)",
        "-- Compatible with MySQL 8.0+ and MySQL 9.x (idempotent re-runs)",
        "-- =============================================================================",
        "",
        "USE zepto_clone;",
        "",
        "-- -----------------------------------------------------------------------------",
        "-- 1. Categories",
        "-- -----------------------------------------------------------------------------",
    ]

    for slug, name, page_file, icon_class, disp in CATEGORIES:
        lines.append(
            "INSERT INTO categories (slug, name, page_file, icon_class, display_order) "
            f"VALUES ({sql_str(slug)}, {sql_str(name)}, {sql_str(page_file)}, {sql_str(icon_class)}, {disp}) "
            "AS new_row ON DUPLICATE KEY UPDATE "
            "name = new_row.name, page_file = new_row.page_file, "
            "icon_class = new_row.icon_class, display_order = new_row.display_order;"
        )

    lines.extend([
        "",
        "-- -----------------------------------------------------------------------------",
        "-- 2. Sections",
        "-- -----------------------------------------------------------------------------",
    ])
    for sec_slug, (title, cat_slug, disp) in sections_map.items():
        lines.append(
            "INSERT INTO sections (slug, title, category_id, display_order) "
            f"VALUES ({sql_str(sec_slug)}, {sql_str(title)}, "
            f"(SELECT id FROM categories WHERE slug = {sql_str(cat_slug)}), {disp}) "
            "AS new_row ON DUPLICATE KEY UPDATE "
            "title = new_row.title, category_id = new_row.category_id, display_order = new_row.display_order;"
        )

    lines.extend([
        "",
        "-- -----------------------------------------------------------------------------",
        f"-- 3. Products ({len(products_map)} unique items extracted from 9 HTML pages)",
        "-- -----------------------------------------------------------------------------",
    ])
    for p in products_map.values():
        lines.append(
            "INSERT INTO products (slug, name, description, unit, price, image_url, primary_section_id, stock_qty, is_active) "
            f"VALUES ({sql_str(p['slug'])}, {sql_str(p['name'])}, {sql_str(p['desc'])}, "
            f"{sql_str(p['unit'])}, {p['price']:.2f}, {sql_str(p['img'])}, "
            f"(SELECT id FROM sections WHERE slug = {sql_str(p['primary_section_slug'])}), 100, 1) "
            "AS new_row ON DUPLICATE KEY UPDATE "
            "name = new_row.name, description = new_row.description, unit = new_row.unit, "
            "price = new_row.price, image_url = new_row.image_url, primary_section_id = new_row.primary_section_id;"
        )

    lines.extend([
        "",
        "-- -----------------------------------------------------------------------------",
        f"-- 4. Page-Section Product Mappings ({len(page_section_items)} card placements)",
        "-- -----------------------------------------------------------------------------",
    ])
    for cat_slug, sec_slug, prod_slug, sort_order in page_section_items:
        lines.append(
            "INSERT INTO page_section_items (category_id, section_id, product_id, sort_order) VALUES ("
            f"(SELECT id FROM categories WHERE slug = {sql_str(cat_slug)}), "
            f"(SELECT id FROM sections WHERE slug = {sql_str(sec_slug)}), "
            f"(SELECT id FROM products WHERE slug = {sql_str(prod_slug)}), "
            f"{sort_order}) "
            "AS new_row ON DUPLICATE KEY UPDATE sort_order = new_row.sort_order;"
        )

    lines.extend([
        "",
        "-- -----------------------------------------------------------------------------",
        f"-- 5. Service Areas ({len(areas)} Bengaluru localities)",
        "-- -----------------------------------------------------------------------------",
    ])
    for area in areas:
        pin = PINCODES.get(area, "560001")
        lines.append(
            "INSERT INTO service_areas (area_name, city, pincode, delivery_eta_mins, is_serviceable) "
            f"VALUES ({sql_str(area)}, 'Bengaluru', {sql_str(pin)}, 10, 1) "
            "AS new_row ON DUPLICATE KEY UPDATE "
            "city = new_row.city, pincode = new_row.pincode, is_serviceable = new_row.is_serviceable;"
        )

    # Demo users, addresses, and orders so analytics views return meaningful data right away
    lines.extend([
        "",
        "-- -----------------------------------------------------------------------------",
        "-- 6. Demo Users, Addresses & Sample Orders (for immediate Analytics testing)",
        "-- -----------------------------------------------------------------------------",
        "INSERT INTO users (phone, full_name, email) VALUES ('9876543210', 'Aarav Sharma', 'aarav@example.com') "
        "AS new_row ON DUPLICATE KEY UPDATE full_name = new_row.full_name;",
        "INSERT INTO users (phone, full_name, email) VALUES ('9876501234', 'Diya Nair', 'diya@example.com') "
        "AS new_row ON DUPLICATE KEY UPDATE full_name = new_row.full_name;",
        "INSERT INTO users (phone, full_name, email) VALUES ('9900112233', 'Rohan Verma', 'rohan@example.com') "
        "AS new_row ON DUPLICATE KEY UPDATE full_name = new_row.full_name;",
        "",
        "INSERT INTO addresses (user_id, tag, flat_building, street_landmark, area_id, area_name, city, pincode, is_default) "
        "SELECT u.id, 'Home', 'Flat 402, Sunshine Apts', '100 Feet Road', sa.id, sa.area_name, sa.city, sa.pincode, 1 "
        "FROM users u JOIN service_areas sa ON sa.area_name = 'Indiranagar' "
        "WHERE u.phone = '9876543210' AND NOT EXISTS (SELECT 1 FROM addresses WHERE user_id = u.id);",
        "INSERT INTO addresses (user_id, tag, flat_building, street_landmark, area_id, area_name, city, pincode, is_default) "
        "SELECT u.id, 'Work', '5th Floor, Orion Tech Park', 'Sony World Signal', sa.id, sa.area_name, sa.city, sa.pincode, 1 "
        "FROM users u JOIN service_areas sa ON sa.area_name = 'Koramangala' "
        "WHERE u.phone = '9876501234' AND NOT EXISTS (SELECT 1 FROM addresses WHERE user_id = u.id);",
        "INSERT INTO addresses (user_id, tag, flat_building, street_landmark, area_id, area_name, city, pincode, is_default) "
        "SELECT u.id, 'Home', 'Villa 12, Palm Meadows', 'Varthur Main Road', sa.id, sa.area_name, sa.city, sa.pincode, 1 "
        "FROM users u JOIN service_areas sa ON sa.area_name = 'Whitefield' "
        "WHERE u.phone = '9900112233' AND NOT EXISTS (SELECT 1 FROM addresses WHERE user_id = u.id);",
        "",
    ])

    sample_orders = [
        (
            "ZEP-DEMO-1001", "9876543210", "Indiranagar",
            "Home - Flat 402, Sunshine Apts, 100 Feet Road, Indiranagar, Bengaluru 560038",
            "delivered", "upi", "DATE_SUB(NOW(), INTERVAL 4 DAY)",
            [("ariel-matic", 1), ("comfort", 1)],
        ),
        (
            "ZEP-DEMO-1002", "9876501234", "Koramangala",
            "Work - 5th Floor, Orion Tech Park, Sony World Signal, Koramangala, Bengaluru 560034",
            "delivered", "card", "DATE_SUB(NOW(), INTERVAL 3 DAY)",
            [("fresh-red-tomatoes", 2), ("fresh-pink-onions", 2)],
        ),
        (
            "ZEP-DEMO-1003", "9900112233", "Whitefield",
            "Home - Villa 12, Palm Meadows, Varthur Main Road, Whitefield, Bengaluru 560066",
            "out_for_delivery", "upi", "DATE_SUB(NOW(), INTERVAL 1 DAY)",
            [("surf-excel", 1), ("tide-plus", 2)],
        ),
        (
            "ZEP-DEMO-1004", "9876543210", "Indiranagar",
            "Home - Flat 402, Sunshine Apts, 100 Feet Road, Indiranagar, Bengaluru 560038",
            "placed", "cod", "NOW()",
            [("vanish-oxi-action", 1)],
        ),
    ]

    for order_no, phone, area, snapshot, status, pay, created_expr, items in sample_orders:
        subtotal = sum(products_map[s]["price"] * q for s, q in items if s in products_map)
        if subtotal == 0:
            continue
        delivery_fee = 0.0 if subtotal > 199 else 25.0
        handling_fee = 5.0
        grand_total = subtotal + delivery_fee + handling_fee
        lines.append(
            "INSERT IGNORE INTO orders "
            "(order_number, user_id, address_id, delivery_address_snapshot, delivery_area_name, "
            "subtotal, delivery_fee, handling_fee, grand_total, status, payment_method, created_at) "
            f"SELECT {sql_str(order_no)}, u.id, "
            "(SELECT a.id FROM addresses a WHERE a.user_id = u.id LIMIT 1), "
            f"{sql_str(snapshot)}, {sql_str(area)}, "
            f"{subtotal:.2f}, {delivery_fee:.2f}, {handling_fee:.2f}, {grand_total:.2f}, "
            f"{sql_str(status)}, {sql_str(pay)}, {created_expr} "
            f"FROM users u WHERE u.phone = {sql_str(phone)};"
        )
        for p_slug, qty in items:
            p = products_map.get(p_slug)
            if not p:
                continue
            lt = p["price"] * qty
            lines.append(
                "INSERT INTO order_items "
                "(order_id, product_id, product_name_snapshot, unit_snapshot, image_url_snapshot, unit_price, quantity, line_total) "
                f"SELECT o.id, p.id, p.name, p.unit, p.image_url, p.price, {qty}, {lt:.2f} "
                f"FROM orders o JOIN products p ON p.slug = {sql_str(p_slug)} "
                f"WHERE o.order_number = {sql_str(order_no)} "
                "AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.product_id = p.id);"
            )

    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUT_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_FILE}")
    print(f"  Categories: {len(CATEGORIES)}")
    print(f"  Sections:   {len(sections_map)}")
    print(f"  Products:   {len(products_map)}")
    print(f"  Mappings:   {len(page_section_items)}")
    print(f"  Areas:      {len(areas)}")


if __name__ == "__main__":
    main()
