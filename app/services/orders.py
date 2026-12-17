from sqlalchemy.orm import Session

from app.models import Order, OrderItem
from app.schemas import OrderOut
from app.services.cart import COMMERCE_LOCK, CartService, cart_fingerprint
from app.services.inventory import InventoryService


class OrderService:
    def __init__(self, db: Session, session_id: str):
        self.db = db
        self.session_id = session_id

    def place(self, confirmed: bool, expected_cart: tuple | None = None) -> dict:
        with COMMERCE_LOCK:
            try:
                self.db.expire_all()
                service = CartService(self.db, self.session_id)
                summary = service.view()
                if not summary.items:
                    raise ValueError("Cart is empty")
                if confirmed is not True or (
                    expected_cart is not None and cart_fingerprint(summary) != expected_cart
                ):
                    return {"status": "needs_confirmation", "cart": summary.model_dump(mode="json")}
                # Lock the cart row on PostgreSQL; SQLite uses the process lock above.
                cart = service.cart()
                self.db.refresh(cart, with_for_update=True)
                inventory = InventoryService(self.db)
                order = Order(session_id=self.session_id, total=summary.grand_total)
                for item in summary.items:
                    inventory.reserve(item.product_id, item.quantity)
                    order.items.append(
                        OrderItem(
                            product_id=item.product_id,
                            quantity=item.quantity,
                            unit_price=item.unit_price,
                        )
                    )
                self.db.add(order)
                cart.items.clear()
                self.db.flush()
                result = OrderOut.model_validate(order).model_dump(mode="json")
                self.db.commit()
                return result
            except Exception:
                self.db.rollback()
                raise

    def get(self, order_id: int) -> OrderOut:
        order = self.db.get(Order, order_id)
        if order is None:
            raise ValueError("Unknown order")
        return OrderOut.model_validate(order)
