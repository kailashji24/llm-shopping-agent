from app.db import init_db
from app.services.catalog import search_products


def test_health_and_docs(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/docs").status_code == 200
    assert client.get("/openapi.json").status_code == 200


def test_seed_and_filters(client):
    products = client.get("/products").json()
    assert len(products) == 30
    assert len({p["category"] for p in products}) == 5
    assert any(p["stock"] == 0 for p in products)
    assert any(p["stock"] == 1 for p in products)
    result = client.get(
        "/products", params={"query": "wireless", "category": "headphones", "max_price": 3000}
    )
    assert result.status_code == 200
    assert result.json()
    assert all(p["category"] == "headphones" and float(p["price"]) <= 3000 for p in result.json())


def test_get_product_and_missing(client):
    assert client.get("/products/1").json()["id"] == 1
    assert client.get("/products/99999").status_code == 404
    assert client.get("/products", params={"max_price": -1}).status_code == 422


def test_seed_idempotent(db, settings):
    init_db(db.get_bind(), settings.seed_file)
    assert len(search_products(db)) == 30


def test_unknown_keyword(db):
    assert search_products(db, "spaceship") == []
