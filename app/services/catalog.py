import re
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Product
from app.schemas import ProductOut

STOP_WORDS = {
    "find",
    "show",
    "me",
    "a",
    "an",
    "the",
    "under",
    "below",
    "please",
    "for",
    "buy",
    "want",
}


def get_product(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if product is None:
        raise ValueError("Unknown product")
    return product


def product_dict(product: Product) -> dict:
    return ProductOut.model_validate(product).model_dump(mode="json")


def search_products(
    db: Session,
    query: str = "",
    category: str | None = None,
    max_price: Decimal | None = None,
    limit: int = 100,
) -> list[Product]:
    statement = select(Product).order_by(Product.id)
    if category:
        statement = statement.where(Product.category == category.lower())
    if max_price is not None:
        statement = statement.where(Product.price <= max_price)
    products = list(db.scalars(statement))
    terms = [t for t in re.findall(r"[a-z]+", query.lower()) if t not in STOP_WORDS]
    if not terms:
        return products[:limit] if not query.strip() else []
    ranked = []
    for product in products:
        text = " ".join(
            [product.name, product.category, product.description, *product.tags]
        ).lower()
        score = sum(term in text for term in terms)
        if score:
            ranked.append((score, product))
    ranked.sort(key=lambda pair: (-pair[0], pair[1].price, pair[1].id))
    return [product for _, product in ranked[:limit]]
