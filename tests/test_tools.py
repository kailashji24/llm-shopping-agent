import json

import pytest

from app.agent.tools import ToolRunner, tool_definitions
from app.services.cart import CartService
from app.services.retrieval import RetrievalService


@pytest.fixture
def runner(db, settings):
    return ToolRunner(db, "alice", RetrievalService(settings))


def test_all_tools_have_schemas():
    definitions = tool_definitions()
    assert len(definitions) == 7
    assert all(d["function"]["parameters"]["additionalProperties"] is False for d in definitions)


def test_read_tools(runner):
    assert runner.run("search_products", {"query": "wireless"})["products"]
    assert runner.run("get_product", {"product_id": 1})["id"] == 1
    result = runner.run("compare_products", {"product_ids": [1, 2]})
    assert len(result["products"]) == 2
    assert all("tags" in product for product in result["products"])
    json.dumps(result)


@pytest.mark.parametrize(
    "name,args",
    [
        ("add_to_cart", {"product_id": 1, "quantity": 0}),
        ("add_to_cart", {"product_id": 1, "quantity": True}),
        ("add_to_cart", {"product_id": 1, "session_id": "bob"}),
        ("get_product", {"product_id": "1"}),
        ("compare_products", {"product_ids": [1]}),
        ("compare_products", {"product_ids": [1, 2, 3, 4, 5]}),
        ("search_products", {"query": "headphones", "limit": 0}),
        ("search_products", {"query": "headphones", "max_price": -1}),
        ("place_order", {"confirmed": "true"}),
        ("view_cart", {"session_id": "bob"}),
    ],
)
def test_invalid_arguments(runner, name, args):
    assert runner.run(name, args)["error"]["code"] == "invalid_arguments"


def test_tool_errors(runner):
    assert runner.run("execute_sql", {})["error"]["code"] == "unknown_tool"
    assert runner.run("add_to_cart", {"product_id": 4})["error"]["code"] == "business_rule"
    assert runner.run("compare_products", {"product_ids": [1, 1]})["error"]


def test_cart_and_order_tools(runner, db):
    assert runner.run("add_to_cart", {"product_id": 1})["items"]
    assert runner.run("view_cart", {})["grand_total"] == "1499.00"
    assert not CartService(db, "bob").view().items
    assert runner.run("place_order", {"confirmed": False})["status"] == "needs_confirmation"
    assert runner.run("place_order", {"confirmed": True})["status"] == "confirmed"
    assert not runner.run("remove_from_cart", {"product_id": 1})["items"]
