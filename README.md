# 🛒 Zepto Frontend Clone

A responsive frontend clone of the Zepto grocery delivery website built using **HTML, CSS, and JavaScript**. The project recreates the modern shopping experience with a clean UI, sticky navigation, product cards, and a login popup inspired by the original Zepto design.

## 🚀 Features

- 🏠 Modern Zepto-inspired homepage and 8 category pages
- 🔍 Search bar with live filtering
- 📍 Delivery location & saved address management backed by MySQL
- 📂 Sticky navigation bar & dark/light mode toggle
- 🛍️ Product cards with MySQL-backed IDs, pricing, and Add button
- 👤 Phone + OTP login modal with MySQL-backed session tokens
- 🛒 Slide-over shopping cart synced with MySQL & server-side bill calculation
- 🧾 Customer Order History page (`orders.html`) with expandable receipts, reorder & cancel
- 📊 Store Analytics Dashboard (`analytics.html`) powered by 5 MySQL views
- 📱 Responsive design for desktop, tablet, and mobile

## 🛠️ Built With

- HTML5, CSS3, Vanilla JavaScript, Bootstrap Icons
- Python 3.11+ & **FastAPI** (REST API + static frontend serving + auto Swagger docs)
- **MySQL 8.0+ / 9.x** (raw parameterized SQL via `PyMySQL`)

## 📂 Project Structure

```
zepto-clone/
│
├── index.html                  # Homepage (All Essentials)
├── cafe.html, home.html, toys.html, fresh.html,
│   electronics.html, mobiles.html, beauty.html, fashion.html
├── orders.html                 # Customer Order History page (logged-in user)
├── analytics.html              # Store Analytics Dashboard (MySQL views)
├── styles.css
├── script.js                   # Frontend logic integrated with FastAPI + MySQL
├── README.md
│
├── database/
│   ├── schema.sql              # MySQL 8/9 DDL (12 tables, FKs, indexes, checks)
│   ├── seed.sql                # Auto-generated seed (205 products, 15 areas, demo data)
│   └── analytics.sql           # 5 MySQL views for revenue, products, categories & areas
│
├── backend/
│   ├── main.py                 # FastAPI app (API routers + static frontend serving)
│   ├── config.py               # Environment settings loader (.env)
│   ├── db.py                   # PyMySQL raw parameterized SQL helpers
│   ├── auth.py                 # OTP session token auth & server-side bill calculation
│   ├── schemas.py              # Pydantic request/response models
│   ├── requirements.txt        # Python dependencies
│   ├── .env.example            # Template for local MySQL credentials
│   └── routers/                # catalog, auth, addresses, cart, orders, analytics
│
├── scripts/
│   ├── generate_seed.py        # Re-extracts HTML product cards -> database/seed.sql
│   └── init_db.py              # Executes schema.sql, seed.sql, and analytics.sql
│
└── i/                          # Product and brand images
```

## 📸 Screenshots

### Homepage

Add a screenshot here.

### Login Popup

Add a screenshot here.

## 💻 Getting Started

1. Clone the repository

```bash
git clone https://github.com/your-username/zepto-clone.git
```

2. Open the project folder

```bash
cd zepto-clone
```

3. Open `index.html` in your browser.

No additional setup is required for the static preview.

## 🗄️ MySQL Database & FastAPI Backend Setup

This project includes a **MySQL 8.0+ / 9.x SQL database** (`database/schema.sql`, `database/seed.sql`, `database/analytics.sql`) and a **FastAPI backend** (`backend/`) using raw parameterized SQL queries (`%s`) via PyMySQL.

### Prerequisites

- **MySQL Server 8.0+ / 9.x** (e.g., MySQL Server 9.6)
- **MySQL Workbench** (optional, useful for inspecting tables and running SQL directly)
- **Python 3.11+**

### 1. Install Backend Dependencies

```powershell
pip install -r backend/requirements.txt
```

This installs `fastapi`, `uvicorn`, `pydantic`, `PyMySQL`, `cryptography`, and `python-dotenv`.

### 2. Verify Your MySQL Service Is Running (Windows)

Open **Services** (`Win + R` → `services.msc`) and make sure **`MySQL96`** (or your MySQL service name) is **Running**.

Or start it from an Administrator PowerShell:

```powershell
Start-Service MySQL96
```

### 3. Configure MySQL Credentials

Copy `backend/.env.example` to `backend/.env`:

```powershell
copy backend\.env.example backend\.env
```

Open `backend/.env` and verify your local MySQL settings:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password_here
DB_NAME=zepto_clone

FREE_DELIVERY_THRESHOLD=199
DELIVERY_FEE=25
HANDLING_FEE=5
OTP_EXPIRE_MINUTES=5
SESSION_EXPIRE_DAYS=30
DEMO_OTP_MODE=true
```

### 4. Initialize the Database (Schema + 205 Products + Analytics Views)

Run the helper script from the project root:

```powershell
python scripts/init_db.py
```

This executes all three SQL files in order, creating **12 tables**, **9 categories**, **28 unique sections**, **205 unique products**, **236 page-section card placements**, **15 Bengaluru service areas**, **3 demo users**, **4 sample orders**, and **5 analytics views**.

Or run these three SQL files in order inside **MySQL Workbench**:
1. `database/schema.sql`
2. `database/seed.sql`
3. `database/analytics.sql`

> To regenerate `database/seed.sql` after editing any HTML product cards, run:
> ```powershell
> python scripts/generate_seed.py
> ```

### 5. Start the FastAPI Server

```powershell
uvicorn backend.main:app --reload
```

Leave this terminal running while testing in your browser.

---

## 🧪 Running & Testing the Website

### Test Live in Your Browser

| Page / Endpoint | URL | What to Test |
|---|---|---|
| **Health Check** | `http://127.0.0.1:8000/api/health` | Confirm `"db_connected": true` |
| **Storefront** | `http://127.0.0.1:8000/` | Log in via OTP, add items, save an address, place an order |
| **Order History** | `http://127.0.0.1:8000/orders.html` | Log in with a demo phone below, expand **View Items**, test **Reorder** or **Cancel Order** |
| **Analytics Dashboard** | `http://127.0.0.1:8000/analytics.html` | Check KPI cards, daily revenue chart, category share bars, top products, and area demand |
| **Swagger API Docs** | `http://127.0.0.1:8000/docs` | Inspect and interactively execute any API endpoint |

**Seeded Demo Accounts** (click **Generate OTP** — when `DEMO_OTP_MODE=true`, a random 4-digit OTP is sent as a browser/toast notification instead of appearing inside the login box, and entering anything else shows **`OTP wrong`**):
- `9876543210` — Aarav Sharma (Indiranagar)
- `9876501234` — Diya Nair (Koramangala)
- `9900112233` — Rohan Verma (Whitefield)

### Test Directly as a MySQL Server

Connect via **MySQL Workbench** (`127.0.0.1:3306`) or via PowerShell:

```powershell
& "C:\Program Files\MySQL\MySQL Server 9.6\bin\mysql.exe" -u root -p zepto_clone
```

Then run these verification & analytics queries:

```sql
SHOW TABLES;
SELECT COUNT(*) AS products FROM products;
SELECT * FROM v_analytics_summary;
SELECT * FROM v_revenue_daily;
SELECT * FROM v_top_products LIMIT 10;
SELECT * FROM v_category_breakdown;
SELECT * FROM v_area_demand;
```

### Why the Analytics Page Has an "API Docs" Button (`/docs#/Analytics`)

On `analytics.html`, the **API Docs** button links directly to `http://127.0.0.1:8000/docs#/Analytics` (note: FastAPI generates `/docs` automatically in memory — it is not a separate file you have to maintain). It is included on the Analytics page for a few practical reasons:

- **Direct endpoint testing without Postman or curl:** Clicking it jumps straight to the **Analytics** section of FastAPI's interactive Swagger UI, where you can run **Try it out → Execute** on every analytics endpoint (`/summary`, `/revenue-daily`, `/top-products`, `/category-breakdown`, `/area-demand`).
- **Verify raw JSON vs. UI charts:** When building or debugging the dashboard, you can compare the raw JSON returned from MySQL views side-by-side against the charts and tables rendered on `analytics.html`.
- **Explore query parameters easily:** It documents accepted query params such as `days` (1–365 on `/api/analytics/revenue-daily`) and `limit` (1–100 on `/api/analytics/top-products`) along with validation rules.
- **Zero extra maintenance:** Because FastAPI derives Swagger UI directly from the router definitions in `backend/routers/analytics.py`, the docs stay automatically up to date whenever you add or change an endpoint.

### Quick Troubleshooting

- **`Access denied for user 'root'`** → Double-check `DB_PASSWORD` in `backend/.env`.
- **`Can't connect to MySQL server on '127.0.0.1'`** → Make sure the `MySQL96` Windows service is running.
- **`API Offline` badge on `orders.html` or `analytics.html`** → Open pages via `http://127.0.0.1:8000/...` (not `file://`) while `uvicorn backend.main:app --reload` is running.

### Key API Endpoints

- **Catalog:** `/api/categories`, `/api/sections`, `/api/products`, `/api/products/{id}`, `/api/pages/{slug}`, `/api/service-areas`
- **Auth (Phone + OTP):** `/api/auth/request-otp`, `/api/auth/verify-otp`, `/api/auth/me`, `/api/auth/logout` (generates a random 4-digit OTP and returns `demo_otp` when `DEMO_OTP_MODE=true`; wrong code returns `"OTP wrong"`)
- **Addresses:** `GET/POST /api/addresses`, `DELETE /api/addresses/{id}`
- **Cart:** `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/{product_id}`, `DELETE /api/cart/items/{product_id}`
- **Orders:** `POST /api/orders/checkout`, `GET /api/orders`, `GET /api/orders/{id}`, `PATCH /api/orders/{id}/status`
- **Analytics (MySQL Views):** `/api/analytics/summary`, `/api/analytics/revenue-daily`, `/api/analytics/top-products`, `/api/analytics/category-breakdown`, `/api/analytics/area-demand`

## 📱 Responsive Design

The website is optimized for:

- Desktop
- Tablet
- Mobile

## 🎯 Future Improvements

- User authentication
- Shopping cart functionality
- Product filtering
- Category pages
- Checkout page


## 👨‍💻 Author

**Ravi Tej**

- GitHub: https://github.com/ravitej0407

## ⭐ Show Your Support

If you like this project, consider giving it a ⭐ on GitHub.

---

**Disclaimer:** This project is created for educational and learning purposes only. It is not affiliated with or endorsed by Zepto.
