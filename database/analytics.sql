-- =============================================================================
-- Zepto Clone - MySQL Analytics Views & Reference Queries
-- Run after schema.sql and seed.sql
-- =============================================================================

USE zepto_clone;

-- 1. High-level KPI Summary
CREATE OR REPLACE VIEW v_analytics_summary AS
SELECT
    (SELECT COUNT(*) FROM orders WHERE status <> 'cancelled')              AS total_orders,
    (SELECT COALESCE(SUM(grand_total), 0) FROM orders WHERE status <> 'cancelled')
                                                                           AS total_revenue,
    (SELECT COALESCE(AVG(grand_total), 0) FROM orders WHERE status <> 'cancelled')
                                                                           AS avg_order_value,
    (SELECT COUNT(*) FROM orders WHERE status = 'cancelled')               AS cancelled_orders,
    (SELECT COALESCE(SUM(oi.quantity), 0)
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
      WHERE o.status <> 'cancelled')                                       AS total_units_sold,
    (SELECT COUNT(*) FROM users)                                           AS total_users,
    (SELECT COUNT(*) FROM products WHERE is_active = 1)                    AS active_products,
    (SELECT COUNT(*) FROM service_areas WHERE is_serviceable = 1)          AS serviceable_areas;

-- 2. Daily Revenue & Order Trend
CREATE OR REPLACE VIEW v_revenue_daily AS
SELECT
    DATE(o.created_at)                          AS order_date,
    COUNT(*)                                    AS order_count,
    ROUND(SUM(o.subtotal), 2)                   AS items_subtotal,
    ROUND(SUM(o.delivery_fee + o.handling_fee), 2) AS fees_collected,
    ROUND(SUM(o.grand_total), 2)                AS total_revenue,
    ROUND(AVG(o.grand_total), 2)                AS avg_order_value
FROM orders o
WHERE o.status <> 'cancelled'
GROUP BY DATE(o.created_at)
ORDER BY order_date DESC;

-- 3. Top Selling Products
CREATE OR REPLACE VIEW v_top_products AS
SELECT
    p.id                                        AS product_id,
    p.name                                      AS product_name,
    p.unit                                      AS unit,
    c.slug                                      AS category_slug,
    c.name                                      AS category_name,
    s.title                                     AS section_title,
    COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN oi.quantity ELSE 0 END), 0)
                                                AS units_sold,
    ROUND(COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN oi.line_total ELSE 0 END), 0), 2)
                                                AS total_revenue,
    COUNT(DISTINCT CASE WHEN o.status <> 'cancelled' THEN oi.order_id END)
                                                AS order_count,
    p.stock_qty                                 AS current_stock
FROM products p
JOIN sections s   ON s.id = p.primary_section_id
JOIN categories c ON c.id = s.category_id
LEFT JOIN order_items oi ON oi.product_id = p.id
LEFT JOIN orders o       ON o.id = oi.order_id
GROUP BY p.id, p.name, p.unit, c.slug, c.name, s.title, p.stock_qty
ORDER BY total_revenue DESC, units_sold DESC;

-- 4. Category Breakdown (Catalog + Sales)
CREATE OR REPLACE VIEW v_category_breakdown AS
SELECT
    c.id                                        AS category_id,
    c.slug                                      AS category_slug,
    c.name                                      AS category_name,
    COUNT(DISTINCT p.id)                        AS product_count,
    COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN oi.quantity ELSE 0 END), 0)
                                                AS units_sold,
    ROUND(COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN oi.line_total ELSE 0 END), 0), 2)
                                                AS total_revenue,
    ROUND(
        100.0 * COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN oi.line_total ELSE 0 END), 0)
        / NULLIF((SELECT SUM(oi2.line_total)
                    FROM order_items oi2
                    JOIN orders o2 ON o2.id = oi2.order_id
                   WHERE o2.status <> 'cancelled'), 0),
        2
    )                                           AS revenue_share_pct
FROM categories c
LEFT JOIN sections s     ON s.category_id = c.id
LEFT JOIN products p     ON p.primary_section_id = s.id AND p.is_active = 1
LEFT JOIN order_items oi ON oi.product_id = p.id
LEFT JOIN orders o       ON o.id = oi.order_id
GROUP BY c.id, c.slug, c.name
ORDER BY total_revenue DESC, product_count DESC;

-- 5. Demand by Delivery Area
CREATE OR REPLACE VIEW v_area_demand AS
SELECT
    o.delivery_area_name                        AS area_name,
    COUNT(*)                                    AS order_count,
    COUNT(DISTINCT o.user_id)                   AS unique_customers,
    ROUND(SUM(o.grand_total), 2)                AS total_revenue,
    ROUND(AVG(o.grand_total), 2)                AS avg_order_value
FROM orders o
WHERE o.status <> 'cancelled'
GROUP BY o.delivery_area_name
ORDER BY total_revenue DESC, order_count DESC;

-- -----------------------------------------------------------------------------
-- Example ad-hoc SQL queries (run in MySQL Workbench):
--   SELECT * FROM v_analytics_summary;
--   SELECT * FROM v_revenue_daily LIMIT 30;
--   SELECT * FROM v_top_products LIMIT 10;
--   SELECT * FROM v_category_breakdown;
--   SELECT * FROM v_area_demand;
-- -----------------------------------------------------------------------------
