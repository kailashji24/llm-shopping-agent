import json
from pathlib import Path

from sqlalchemy import create_engine, event, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.models import Base, Product


def make_engine(url: str):
    parsed = make_url(url)
    if parsed.drivername == "postgresql":
        # render_as_string preserves passwords; str(URL) masks them.
        url = parsed.set(drivername="postgresql+psycopg").render_as_string(hide_password=False)
    sqlite = parsed.get_backend_name() == "sqlite"
    if sqlite and parsed.database and parsed.database != ":memory:":
        Path(parsed.database).parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        url, connect_args={"check_same_thread": False, "timeout": 30} if sqlite else {}
    )
    if sqlite:

        @event.listens_for(engine, "connect")
        def configure_sqlite(connection, _record):
            cursor = connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


def init_db(engine, seed_file: Path):
    Base.metadata.create_all(engine)
    with Session(engine) as db, db.begin():
        if db.scalar(select(Product.id).limit(1)) is None:
            db.add_all(Product(**row) for row in json.loads(seed_file.read_text(encoding="utf-8")))


def session_factory(engine):
    return sessionmaker(engine, expire_on_commit=False)
