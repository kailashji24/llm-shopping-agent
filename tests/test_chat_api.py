import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from test_agent import FakeLLM, call

from app.main import create_app


def test_chat_without_key_returns_fallback(client):
    response = client.post("/chat", json={"session_id": "alice", "message": "wireless headphones"})
    assert response.status_code == 200
    body = response.json()
    assert "unavailable" in body["reply"]
    assert body["fallback_products"]
    assert body["tool_calls"] == []
    assert body["cart"]["session_id"] == "alice"


def test_chat_network_exception_is_200(settings):
    with TestClient(create_app(settings, FakeLLM(RuntimeError("network timeout")))) as client:
        response = client.post("/chat", json={"session_id": "alice", "message": "wireless"})
        assert response.status_code == 200
        assert "unavailable" in response.json()["reply"]


def test_end_to_end_mock_order(settings):
    llm = FakeLLM(
        call("search_products", {"query": "wireless", "category": "headphones", "max_price": 3000}),
        call("add_to_cart", {"product_id": 1}),
        call("place_order", {"confirmed": True}),
        call("place_order", {"confirmed": True}),
    )
    with TestClient(create_app(settings, llm)) as client:
        response = client.post(
            "/chat",
            json={
                "session_id": "alice",
                "message": (
                    "find wireless headphones under 3000, add the cheapest to my cart, then order"
                ),
            },
        )
        assert response.status_code == 200
        assert response.json()["tool_calls"][-1]["result_summary"]["status"] == "needs_confirmation"
        assert client.get("/products/1").json()["stock"] == 12
        response = client.post(
            "/chat", json={"session_id": "alice", "message": "yes, place the order"}
        )
        order = response.json()["tool_calls"][0]["result_summary"]
        assert order["status"] == "confirmed"
        assert order["total"] == "1499.00"
        assert client.get(f"/orders/{order['id']}").json()["total"] == "1499.00"
        assert client.get("/cart/alice").json()["items"] == []
        assert client.get("/products/1").json()["stock"] == 11


def test_cart_without_llm(client):
    assert client.get("/cart/alice").json()["grand_total"] == "0.00"
    response = client.post("/cart/alice/items", json={"product_id": 1, "quantity": 2})
    assert response.status_code == 200
    assert response.json()["grand_total"] == "2998.00"
    assert not client.get("/cart/bob").json()["items"]
    assert client.delete("/cart/alice/items/1").json()["items"] == []
    assert client.delete("/cart/alice/items/1").status_code == 200


def test_api_business_errors(client):
    assert client.post("/cart/alice/items", json={"product_id": 4}).status_code == 400
    assert client.post("/cart/alice/items", json={"product_id": 99999}).status_code == 400
    assert (
        client.post("/cart/alice/items", json={"product_id": 1, "quantity": 0}).status_code == 422
    )
    assert client.get("/orders/99999").status_code == 404


@pytest.mark.parametrize(
    "body",
    [
        {"session_id": "", "message": "hello"},
        {"session_id": "has spaces", "message": "hello"},
        {"session_id": "alice", "message": ""},
        {"session_id": "alice", "message": "x" * 2001},
        {"session_id": "alice", "message": "hello", "confirmed": True},
    ],
)
def test_chat_validation(client, body):
    assert client.post("/chat", json=body).status_code == 422


def test_plain_mock_response(settings):
    with TestClient(create_app(settings, FakeLLM(AIMessage(content="Hello shopper.")))) as client:
        body = client.post("/chat", json={"session_id": "alice", "message": "hello"}).json()
        assert body["reply"] == "Hello shopper."
        assert body["tool_calls"] == []


def test_all_api_routes_have_response_schemas(client):
    schema = client.get("/openapi.json").json()
    for route in schema["paths"].values():
        for operation in route.values():
            assert operation["responses"]["200"]["content"]["application/json"]["schema"]
