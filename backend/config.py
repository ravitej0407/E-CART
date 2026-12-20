"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from pathlib import Path

try:
    from dotenv import load_dotenv

    ENV_PATH = Path(__file__).resolve().parent / ".env"
    if ENV_PATH.exists():
        load_dotenv(ENV_PATH)
except ImportError:
    pass


class Settings:
    PROJECT_ROOT: Path = Path(__file__).resolve().parent.parent
    DB_HOST: str = os.getenv("DB_HOST", "127.0.0.1")
    DB_PORT: int = int(os.getenv("DB_PORT", "3306"))
    DB_USER: str = os.getenv("DB_USER", "root")
    DB_PASSWORD: str = os.getenv("DB_PASSWORD", "")
    DB_NAME: str = os.getenv("DB_NAME", "zepto_clone")

    FREE_DELIVERY_THRESHOLD: float = float(os.getenv("FREE_DELIVERY_THRESHOLD", "199"))
    DELIVERY_FEE: float = float(os.getenv("DELIVERY_FEE", "25"))
    HANDLING_FEE: float = float(os.getenv("HANDLING_FEE", "5"))

    OTP_EXPIRE_MINUTES: int = int(os.getenv("OTP_EXPIRE_MINUTES", "5"))
    SESSION_EXPIRE_DAYS: int = int(os.getenv("SESSION_EXPIRE_DAYS", "30"))
    DEMO_OTP_MODE: bool = os.getenv("DEMO_OTP_MODE", "true").lower() in ("1", "true", "yes")


settings = Settings()
