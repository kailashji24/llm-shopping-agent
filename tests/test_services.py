from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app.models import Order, Product
from app.services.cart import CartService, cart_fingerprint
from app.services.orders import OrderService


def test_add_merge_and_decimal_totals(db):
    cart = CartService(db, "alice")
    cart.add(1)
    cart.add(1, 2)
    result = cart.add(2, 2)
    assert len(result.items) == 2
    assert result.items[0].quantity == 3
    assert result.items[1].line_total == Decimal("5599.00")
    assert result.grand_total == Decimal("10096.00")


@pytest.mark.parametrize("quantity", [0, -1, 1.5, True, "2"])
def test_bad_quantity(db, quantity):
    with pytest.raises(ValueError, match="positive integer"):
        CartService(db, "alice").add(1, quantity)


@pytest.mark.parametrize("product_id,quantity", [(9999, 1), (1, 13), (4, 1)])
def test_unknown_or_unavailable(db, product_id, quantity):
    with pytest.raises(ValueError):
        CartService(db, "alice").add(product_id, quantity)
    assert not CartService(db, "alice").view().items


def test_merged_quantity_cannot_exceed_stock(db):
    cart = CartService(db, "alice")
    cart.add(5)
    with pytest.raises(ValueError, match="stock"):
        cart.add(5)
    assert cart.view().items[0].quantity == 1


def test_remove_and_session_isolation(db):
    alice, bob = CartService(db, "alice"), CartService(db, "bob")
    alice.add(1)
    assert not bob.view().items
    assert alice.remove(9999).items
    assert not alice.remove(1).items
    assert not alice.remove(1).items


def test_empty_order(db):
    with pytest.raises(ValueError, match="empty"):
        OrderService(db, "alice").place(True)


def test_confirmation_changes_nothing(db):
    cart = CartService(db, "alice")
    before = cart.add(5)
    result = OrderService(db, "alice").place(False)
    assert result["status"] == "needs_confirmation"
    assert cart.view() == before
    assert db.get(Product, 5).stock == 1
    assert db.scalar(select(func.count(Order.id))) == 0


def test_confirmed_order(db):
    cart = CartService(db, "alice")
    cart.add(1, 2)
    result = OrderService(db, "alice").place(True)
    assert result["status"] == "confirmed"
    assert Decimal(result["total"]) == Decimal("2998.00")
    assert db.get(Product, 1).stock == 10
    assert not cart.view().items
    assert OrderService(db, "alice").get(result["id"]).items[0].quantity == 2


def test_changed_cart_requires_new_confirmation(db):
    cart = CartService(db, "alice")
    fingerprint = cart_fingerprint(cart.add(1))
    cart.add(2)
    assert OrderService(db, "alice").place(True, fingerprint)["status"] == "needs_confirmation"
    assert len(cart.view().items) == 2


def test_second_order_for_last_item_fails(factory):
    with factory() as first, factory() as second:
        CartService(first, "alice").add(5)
        CartService(second, "bob").add(5)
        OrderService(first, "alice").place(True)
        with pytest.raises(ValueError, match="stock"):
            OrderService(second, "bob").place(True)
        assert CartService(second, "bob").view().items
        assert second.get(Product, 5).stock == 0


def test_failed_multi_item_order_rolls_back_all_stock(db):
    cart = CartService(db, "alice")
    cart.add(1)
    cart.add(5)
    db.get(Product, 5).stock = 0
    db.commit()
    with pytest.raises(ValueError, match="stock"):
        OrderService(db, "alice").place(True)
    assert db.get(Product, 1).stock == 12
    assert len(cart.view().items) == 2
    assert db.scalar(select(func.count(Order.id))) == 0


def test_concurrent_last_item_orders(factory):
    for session_id in ("alice", "bob"):
        with factory() as db:
            CartService(db, session_id).add(5)

    def checkout(session_id):
        with factory() as db:
            try:
                return OrderService(db, session_id).place(True)["status"]
            except ValueError:
                return "out_of_stock"

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(checkout, ["alice", "bob"])) == ["confirmed", "out_of_stock"]
    with factory() as db:
        assert db.get(Product, 5).stock == 0
        assert db.scalar(select(func.count(Order.id))) == 1
