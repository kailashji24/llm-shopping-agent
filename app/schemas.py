from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt


class HealthOut(BaseModel):
    status: str = "ok"


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    category: str
    description: str
    price: Decimal
    stock: int
    tags: list[str]


class CartLineOut(BaseModel):
    product_id: int
    name: str
    quantity: int
    unit_price: Decimal
    line_total: Decimal


class CartOut(BaseModel):
    session_id: str
    items: list[CartLineOut]
    grand_total: Decimal


class OrderLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    product_id: int
    quantity: int
    unit_price: Decimal


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    session_id: str
    status: str
    total: Decimal
    created_at: datetime
    items: list[OrderLineOut]


class ToolArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SearchArgs(ToolArgs):
    query: str = Field(max_length=500)
    max_price: Decimal | None = Field(default=None, ge=0, allow_inf_nan=False)
    category: str | None = Field(default=None, max_length=60)
    limit: StrictInt = Field(default=5, ge=1, le=20)


class ProductArgs(ToolArgs):
    product_id: StrictInt = Field(gt=0)


class CompareArgs(ToolArgs):
    product_ids: list[StrictInt] = Field(min_length=2, max_length=4)


class AddArgs(ProductArgs):
    quantity: StrictInt = Field(default=1, gt=0)


class EmptyArgs(ToolArgs):
    pass


class PlaceOrderArgs(ToolArgs):
    confirmed: StrictBool


class ChatIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_-]+$")
    message: str = Field(min_length=1, max_length=2000)


class ToolCallOut(BaseModel):
    name: str
    args: dict
    result_summary: dict


class ChatOut(BaseModel):
    reply: str
    tool_calls: list[ToolCallOut]
    cart: CartOut
    fallback_products: list[ProductOut] = Field(default_factory=list)
