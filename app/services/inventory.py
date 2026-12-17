from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models import Product


class InventoryService:
    def __init__(self, db: Session):
        self.db = db

    def reserve(self, product_id: int, quantity: int) -> None:
        """Decrement within the caller's transaction; rollback restores all reservations."""
        if type(quantity) is not int or quantity <= 0:
            raise ValueError("Quantity must be a positive integer")
        result = self.db.execute(
            update(Product)
            .where(Product.id == product_id, Product.stock >= quantity)
            .values(stock=Product.stock - quantity)
            .execution_options(synchronize_session=False)
        )
        if result.rowcount != 1:
            raise ValueError(f"Insufficient stock for product {product_id}")
