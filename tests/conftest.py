import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.db import init_db, make_engine, session_factory
from app.main import create_app


@pytest.fixture
def settings(tmp_path):
    return Settings(
        _env_file=None,
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        groq_api_key="",
        retrieval_dir=tmp_path / "retrieval",
    )


@pytest.fixture
def factory(settings):
    engine = make_engine(settings.database_url)
    init_db(engine, settings.seed_file)
    yield session_factory(engine)
    engine.dispose()


@pytest.fixture
def db(factory):
    with factory() as session:
        yield session


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as test_client:
        yield test_client
