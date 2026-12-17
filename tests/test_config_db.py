from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError

from app.config import Settings
from app.db import make_engine
from app.models import Product


def test_environment_settings(monkeypatch):
    monkeypatch.setenv("GROQ_MODEL", "llama-3.1-8b-instant")
    monkeypatch.setenv("GROQ_API_KEY", "fake-test-key")
    config = Settings(_env_file=None)
    assert config.groq_model == "llama-3.1-8b-instant"
    assert "fake-test-key" not in repr(config)


def test_postgres_driver_keeps_password():
    engine = make_engine("postgresql://demo:test-password@localhost:5432/demo")
    assert engine.url.drivername == "postgresql+psycopg"
    assert engine.url.password == "test-password"
    engine.dispose()


def test_database_rejects_negative_stock(db):
    db.add(
        Product(
            name="Invalid",
            category="test",
            description="test",
            price=Decimal("1.00"),
            stock=-1,
            tags=[],
        )
    )
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()
