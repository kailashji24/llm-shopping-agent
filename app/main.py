from contextlib import asynccontextmanager
from decimal import Decimal

from fastapi import Depends, FastAPI, HTTPException, Path, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.agent.agent import ShoppingAgent
from app.config import Settings
from app.db import init_db, make_engine, session_factory
from app.schemas import AddArgs, CartOut, ChatIn, ChatOut, HealthOut, OrderOut, ProductOut
from app.services import catalog
from app.services.cart import CartService
from app.services.orders import OrderService


def get_db(request: Request):
    with request.app.state.sessions() as db:
        yield db


def create_app(settings: Settings | None = None, llm=None) -> FastAPI:
    settings = settings or Settings()
    engine = make_engine(settings.database_url)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init_db(engine, settings.seed_file)
        yield
        engine.dispose()

    app = FastAPI(title="LLM Shopping Agent", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Content-Type"],
    )
    app.state.sessions = session_factory(engine)
    app.state.settings = settings
    app.state.agent = ShoppingAgent(settings, llm=llm)

    @app.get("/health", response_model=HealthOut)
    def health() -> HealthOut:
        return HealthOut()

    @app.get("/products", response_model=list[ProductOut])
    def products(
        query: str = Query("", max_length=500),
        category: str | None = None,
        max_price: Decimal | None = Query(None, ge=0),
        db: Session = Depends(get_db),
    ):
        return catalog.search_products(db, query, category, max_price)

    @app.get("/products/{product_id}", response_model=ProductOut)
    def product(product_id: int, db: Session = Depends(get_db)):
        try:
            return catalog.get_product(db, product_id)
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

    @app.get("/cart/{session_id}", response_model=CartOut)
    def view_cart(
        session_id: str = Path(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_-]+$"),
        db: Session = Depends(get_db),
    ) -> CartOut:
        return CartService(db, session_id).view()

    @app.post("/cart/{session_id}/items", response_model=CartOut)
    def add_cart_item(
        body: AddArgs,
        session_id: str = Path(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_-]+$"),
        db: Session = Depends(get_db),
    ) -> CartOut:
        try:
            return CartService(db, session_id).add(body.product_id, body.quantity)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @app.delete("/cart/{session_id}/items/{product_id}", response_model=CartOut)
    def remove_cart_item(
        product_id: int,
        session_id: str = Path(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_-]+$"),
        db: Session = Depends(get_db),
    ) -> CartOut:
        return CartService(db, session_id).remove(product_id)

    @app.get("/orders/{order_id}", response_model=OrderOut)
    def get_order(order_id: int, db: Session = Depends(get_db)) -> OrderOut:
        try:
            return OrderService(db, "read-only").get(order_id)
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

    @app.post("/chat", response_model=ChatOut)
    def chat(body: ChatIn, db: Session = Depends(get_db)) -> ChatOut:
        return app.state.agent.chat(db, body.session_id, body.message)

    return app


app = create_app()
