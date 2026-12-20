"""Pydantic request and response models for the Zepto Clone API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator


class OTPRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=15)
    name: str | None = Field(default=None, max_length=120)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str) -> str:
        digits = "".join(ch for ch in v if ch.isdigit())
        if len(digits) < 10:
            raise ValueError("Phone number must contain at least 10 digits")
        return digits[-10:]


class OTPVerifyRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=15)
    otp: str = Field(..., min_length=4, max_length=6)
    name: str | None = Field(default=None, max_length=120)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str) -> str:
        digits = "".join(ch for ch in v if ch.isdigit())
        if len(digits) < 10:
            raise ValueError("Phone number must contain at least 10 digits")
        return digits[-10:]


class AddressCreateRequest(BaseModel):
    tag: Literal["Home", "Work", "Other"] = "Home"
    flat_building: str = Field(..., min_length=1, max_length=180)
    street_landmark: str | None = Field(default="", max_length=180)
    area_name: str = Field(..., min_length=1, max_length=100)
    city: str = Field(default="Bengaluru", max_length=80)
    pincode: str = Field(default="560038", min_length=4, max_length=10)
    is_default: bool = True


class CartItemUpsertRequest(BaseModel):
    product_id: int | None = None
    product_slug: str | None = None
    product_name: str | None = None
    quantity: int = Field(default=1, ge=1, le=50)


class CartItemUpdateRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)


class CheckoutItemInput(BaseModel):
    product_id: int | None = None
    product_slug: str | None = None
    product_name: str | None = None
    quantity: int = Field(..., ge=1, le=50)


class CheckoutRequest(BaseModel):
    address_id: int | None = None
    delivery_address_snapshot: str | None = Field(default=None, max_length=500)
    delivery_area_name: str | None = Field(default=None, max_length=100)
    payment_method: Literal["cod", "upi", "card"] = "cod"
    # Optional inline items when checking out a guest/client cart without syncing first
    items: list[CheckoutItemInput] | None = None


class OrderStatusUpdateRequest(BaseModel):
    status: Literal["placed", "packed", "out_for_delivery", "delivered", "cancelled"]
