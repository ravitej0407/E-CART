"""FastAPI entry point serving both the REST API and the static Zepto frontend."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.config import settings
from backend.db import check_health
from backend.routers import addresses, analytics, auth, cart, catalog, orders

app = FastAPI(
    title="Zepto Clone API",
    description="FastAPI + raw MySQL backend powering the Zepto Clone storefront and analytics.",
    version="1.0.0",
)

# Allow local development from file:// or separate dev servers
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["Health"])
def health() -> dict:
    db_ok, db_error = check_health()
    return {
        "status": "ok" if db_ok else "degraded",
        "database": settings.DB_NAME,
        "db_connected": db_ok,
        "db_error": db_error,
    }


# Register API routers before static file mount
app.include_router(catalog.router)
app.include_router(auth.router)
app.include_router(addresses.router)
app.include_router(cart.router)
app.include_router(orders.router)
app.include_router(analytics.router)

# Serve the static storefront directly from the project root
app.mount(
    "/",
    StaticFiles(directory=str(settings.PROJECT_ROOT), html=True),
    name="frontend",
)
