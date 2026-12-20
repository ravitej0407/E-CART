-- =============================================================================
-- Zepto Clone - MySQL Database Schema
-- Compatible with MySQL 8.0+ and MySQL 9.x
-- Usage:
--   SOURCE database/schema.sql;
--   SOURCE database/seed.sql;
--   SOURCE database/analytics.sql;
-- =============================================================================

CREATE DATABASE IF NOT EXISTS zepto_clone
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE zepto_clone;

-- -----------------------------------------------------------------------------
-- 1. Catalog: Categories, Sections, Products, and Page Mappings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    slug          VARCHAR(50)  NOT NULL UNIQUE,
    name          VARCHAR(100) NOT NULL,
    page_file     VARCHAR(60)  NOT NULL,
    icon_class    VARCHAR(80)  NULL,
    display_order INT          NOT NULL DEFAULT 0,
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sections (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    slug          VARCHAR(80)  NOT NULL UNIQUE,
    title         VARCHAR(120) NOT NULL,
    category_id   INT          NOT NULL,
    display_order INT          NOT NULL DEFAULT 0,
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sections_category
        FOREIGN KEY (category_id) REFERENCES categories (id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS products (
    id                 INT AUTO_INCREMENT PRIMARY KEY,
    slug               VARCHAR(140)   NOT NULL UNIQUE,
    name               VARCHAR(150)   NOT NULL,
    description        VARCHAR(255)   NULL,
    unit               VARCHAR(60)    NULL,
    price              DECIMAL(10, 2) NOT NULL,
    image_url          VARCHAR(500)   NOT NULL,
    primary_section_id INT            NOT NULL,
    stock_qty          INT            NOT NULL DEFAULT 100,
    is_active          TINYINT(1)     NOT NULL DEFAULT 1,
    created_at         DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_products_price_positive CHECK (price > 0),
    CONSTRAINT chk_products_stock_nonneg   CHECK (stock_qty >= 0),
    CONSTRAINT fk_products_primary_section
        FOREIGN KEY (primary_section_id) REFERENCES sections (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    INDEX idx_products_name (name),
    INDEX idx_products_active (is_active),
    INDEX idx_products_section (primary_section_id),
    FULLTEXT INDEX ftx_products_search (name, description)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Maps products onto specific category pages/sections without duplicating product rows.
-- Example: "Ariel Matic" exists once in `products`, and appears on both index.html and home.html.
CREATE TABLE IF NOT EXISTS page_section_items (
    category_id INT NOT NULL,
    section_id  INT NOT NULL,
    product_id  INT NOT NULL,
    sort_order  INT NOT NULL DEFAULT 0,
    PRIMARY KEY (category_id, section_id, product_id),
    CONSTRAINT fk_psi_category
        FOREIGN KEY (category_id) REFERENCES categories (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_psi_section
        FOREIGN KEY (section_id) REFERENCES sections (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_psi_product
        FOREIGN KEY (product_id) REFERENCES products (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    INDEX idx_psi_section (section_id),
    INDEX idx_psi_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. Delivery Service Areas
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS service_areas (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    area_name         VARCHAR(100) NOT NULL UNIQUE,
    city              VARCHAR(80)  NOT NULL DEFAULT 'Bengaluru',
    pincode           VARCHAR(10)  NOT NULL,
    delivery_eta_mins INT          NOT NULL DEFAULT 10,
    is_serviceable    TINYINT(1)   NOT NULL DEFAULT 1,
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. Users, OTP Verification & Sessions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    phone      VARCHAR(15)  NOT NULL UNIQUE,
    full_name  VARCHAR(120) NOT NULL DEFAULT 'Zepto Shopper',
    email      VARCHAR(160) NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS otp_codes (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    phone      VARCHAR(15) NOT NULL,
    code       VARCHAR(6)  NOT NULL,
    expires_at DATETIME    NOT NULL,
    is_used    TINYINT(1)  NOT NULL DEFAULT 0,
    created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_otp_phone_created (phone, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT      NOT NULL,
    token      CHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sessions_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    INDEX idx_sessions_user (user_id),
    INDEX idx_sessions_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 4. User Delivery Addresses
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS addresses (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT                            NOT NULL,
    tag             ENUM('Home', 'Work', 'Other')  NOT NULL DEFAULT 'Home',
    flat_building   VARCHAR(180)                   NOT NULL,
    street_landmark VARCHAR(180)                   NULL,
    area_id         INT                            NULL,
    area_name       VARCHAR(100)                   NOT NULL,
    city            VARCHAR(80)                    NOT NULL DEFAULT 'Bengaluru',
    pincode         VARCHAR(10)                    NOT NULL,
    is_default      TINYINT(1)                     NOT NULL DEFAULT 0,
    created_at      DATETIME                       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME                       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_addresses_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_addresses_area
        FOREIGN KEY (area_id) REFERENCES service_areas (id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    INDEX idx_addresses_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 5. Shopping Cart
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cart_items (
    id         INT AUTO_INCREMENT PRIMARY KEY,
    user_id    INT      NOT NULL,
    product_id INT      NOT NULL,
    quantity   INT      NOT NULL DEFAULT 1,
    added_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_cart_user_product UNIQUE (user_id, product_id),
    CONSTRAINT chk_cart_qty_positive CHECK (quantity > 0),
    CONSTRAINT fk_cart_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_cart_product
        FOREIGN KEY (product_id) REFERENCES products (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    INDEX idx_cart_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 6. Orders & Order Line Items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    id                        INT AUTO_INCREMENT PRIMARY KEY,
    order_number              VARCHAR(32)    NOT NULL UNIQUE,
    user_id                   INT            NOT NULL,
    address_id                INT            NULL,
    delivery_address_snapshot VARCHAR(500)   NOT NULL,
    delivery_area_name        VARCHAR(100)   NOT NULL,
    subtotal                  DECIMAL(10, 2) NOT NULL,
    delivery_fee              DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    handling_fee              DECIMAL(10, 2) NOT NULL DEFAULT 5.00,
    grand_total               DECIMAL(10, 2) NOT NULL,
    status                    ENUM('placed', 'packed', 'out_for_delivery', 'delivered', 'cancelled')
                                             NOT NULL DEFAULT 'placed',
    payment_method            ENUM('cod', 'upi', 'card')
                                             NOT NULL DEFAULT 'cod',
    created_at                DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_orders_subtotal_nonneg CHECK (subtotal >= 0),
    CONSTRAINT chk_orders_total_nonneg    CHECK (grand_total >= 0),
    CONSTRAINT fk_orders_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_orders_address
        FOREIGN KEY (address_id) REFERENCES addresses (id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    INDEX idx_orders_user_created (user_id, created_at),
    INDEX idx_orders_status (status),
    INDEX idx_orders_created (created_at),
    INDEX idx_orders_area (delivery_area_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_items (
    id                   INT AUTO_INCREMENT PRIMARY KEY,
    order_id             INT            NOT NULL,
    product_id           INT            NULL,
    product_name_snapshot VARCHAR(150)  NOT NULL,
    unit_snapshot        VARCHAR(60)    NULL,
    image_url_snapshot   VARCHAR(500)   NULL,
    unit_price           DECIMAL(10, 2) NOT NULL,
    quantity             INT            NOT NULL,
    line_total           DECIMAL(10, 2) NOT NULL,
    CONSTRAINT chk_order_items_qty_positive CHECK (quantity > 0),
    CONSTRAINT fk_order_items_order
        FOREIGN KEY (order_id) REFERENCES orders (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_order_items_product
        FOREIGN KEY (product_id) REFERENCES products (id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    INDEX idx_order_items_order (order_id),
    INDEX idx_order_items_product (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
