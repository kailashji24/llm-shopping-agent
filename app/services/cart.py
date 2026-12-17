from decimal import Decimal
from threading import RLock

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Cart, CartItem
from app.schemas import CartLineOut, CartOut
from app.services.catalog import get_product

# This demo serves one process. Serialize cart edits and checkout in that process.
# Inventory still uses conditional SQL updates to prevent overselling across connections.
COMMERCE_LOCK = RLock()


class CartService:
    def __init__(self, db: Session, session_id: str):
        if not session_id or len(session_id) > 100:
            raise ValueError("session_id must contain 1 to 100 characters")
        self.db = db
        self.session_id = session_id

    def cart(self) -> Cart | None:
        return self.db.scalar(select(Cart).where(Cart.session_id == self.session_id))

    def view(self) -> CartOut:
        cart = self.cart()
        items = []
        if cart:
            for line in sorted(cart.items, key=lambda item: item.product_id):
                product = line.product
                items.append(
                    CartLineOut(
                        product_id=product.id,
                        name=product.name,
                        quantity=line.quantity,
                        unit_price=product.price,
                        line_total=product.price * line.quantity,
                    )
                )
        return CartOut(
            session_id=self.session_id,
            items=items,
            grand_total=sum((item.line_total for item in items), Decimal("0.00")),
        )

    def add(self, product_id: int, quantity: int = 1) -> CartOut:
        if type(quantity) is not int or quantity <= 0:
            raise ValueError("Quantity must be a positive integer")
        with COMMERCE_LOCK:
            try:
                self.db.expire_all()
                product = get_product(self.db, product_id)
                cart = self.cart()
                existing = (
                    next((item for item in cart.items if item.product_id == product_id), None)
                    if cart
                    else None
                )
                total = quantity + (existing.quantity if existing else 0)
                if total > product.stock:
                    raise ValueError("Insufficient stock")
                if cart is None:
                    cart = Cart(session_id=self.session_id)
                    self.db.add(cart)
                if existing:
                    existing.quantity = total
                else:
                    cart.items.append(CartItem(product_id=product_id, quantity=quantity))
                self.db.commit()
            except Exception:
                self.db.rollback()
                raise
            self.db.expire_all()
            return self.view()

    def remove(self, product_id: int) -> CartOut:
        with COMMERCE_LOCK:
            try:
                self.db.expire_all()
                cart = self.cart()
                if cart:
                    cart.items[:] = [item for item in cart.items if item.product_id != product_id]
                self.db.commit()
            except Exception:
                self.db.rollback()
                raise
            return self.view()


def cart_fingerprint(cart: CartOut) -> tuple:
    return tuple((item.product_id, item.quantity, str(item.unit_price)) for item in cart.items)
