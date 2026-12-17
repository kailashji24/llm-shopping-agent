# Project: LLM Shopping Agent (agentic commerce demo)

Paste this whole file into Codex as the first message, or save it as `AGENTS.md` in the repo root.

## 1. Goal

Build a small, working **agentic commerce backend**: an LLM agent that helps a shopper by
searching a product catalog, comparing products, managing a cart and placing a **mock** order,
using **tool/function calling**. It is a portfolio project that must be **honest, runnable and tested**,
so every claim I later put on my resume is true.

Owner: Kailash (fresher/junior Python developer, Pune). Skill level: comfortable with Python, FastAPI,
Pydantic, SQLAlchemy, LangChain, FAISS, Pytest, Docker, GitHub Actions. Explain non-obvious decisions briefly.

## 2. Hard rules

1. **Deterministic core, LLM only chooses tools.** Cart, stock and order rules live in plain Python services.
   The LLM never edits the database, stock or prices directly. It can only call the defined tools.
2. **No real payments, no real money, no real merchant APIs.** Orders are mock records.
3. **Never place an order without explicit user confirmation** (see section 6).
4. **The app must work without the LLM** for health, product search and cart endpoints. If the LLM
   fails or the API key is missing, `/chat` returns a clear fallback message and keyword search results,
   not a 500 error.
5. Do not invent features, benchmarks or numbers in the README. Only describe what exists and what tests show.
6. Keep it small and readable. No over-engineering, no frameworks I did not ask for.
7. Secrets only via environment variables. Provide `.env.example`. Never commit real keys.

## 3. Tech stack

- Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.x
- Database: SQLite by default; `DATABASE_URL` env var allows PostgreSQL
- LLM: Groq via LangChain (`langchain-groq`), Llama 3.1 / 3.3 model name from env `GROQ_MODEL`
  (default `llama-3.3-70b-versatile`; allow `llama-3.1-8b-instant`), using native tool calling
- Retrieval: FAISS + `sentence-transformers` (`all-MiniLM-L6-v2`) over product name + description
- Tests: Pytest (+ `httpx`/FastAPI `TestClient`)
- Tooling: Docker, Docker Compose, GitHub Actions (lint + tests), `ruff`

## 4. Repository layout

```
llm-shopping-agent/
├─ app/
│  ├─ main.py                # FastAPI app, routes
│  ├─ config.py              # env settings (pydantic-settings)
│  ├─ db.py                  # engine, session, init + seed
│  ├─ models.py              # SQLAlchemy models
│  ├─ schemas.py             # Pydantic request/response + tool arg schemas
│  ├─ services/
│  │  ├─ catalog.py          # list/get products, keyword fallback search
│  │  ├─ retrieval.py        # FAISS index build/load + semantic search
│  │  ├─ cart.py             # CartService (deterministic rules)
│  │  ├─ orders.py           # OrderService (mock checkout)
│  │  └─ inventory.py        # stock checks / reservation on order
│  └─ agent/
│     ├─ tools.py            # tool definitions wrapping the services
│     ├─ agent.py            # agent loop: LLM -> tool calls -> results -> answer
│     └─ prompts.py          # system prompt
├─ data/products.json        # ~30 seed products
├─ tests/
├─ Dockerfile
├─ docker-compose.yml
├─ .env.example
├─ .github/workflows/ci.yml
├─ pyproject.toml (or requirements.txt)
└─ README.md
```

## 5. Data model

- `Product`: id, name, category, description, price (Decimal, INR), stock (int), tags
- `Cart`: id, session_id
- `CartItem`: cart_id, product_id, quantity
- `Order`: id, session_id, status (`confirmed`), total, created_at
- `OrderItem`: order_id, product_id, quantity, unit_price

Seed `data/products.json` with about 30 realistic products across 4 to 5 categories
(e.g. headphones, laptops, backpacks, water bottles, keyboards), with a few at stock 0 or 1
so out-of-stock logic can be tested. Seed on first startup if the table is empty.

## 6. Agent tools (the "agentic" part)

Each tool has a Pydantic argument schema, validates input, calls a service, and returns JSON.

| Tool | Args | Behavior |
|---|---|---|
| `search_products` | `query: str`, `max_price: float?`, `category: str?`, `limit: int=5` | Semantic search (FAISS), then filter by price/category. Falls back to keyword search if the index is unavailable. |
| `get_product` | `product_id: int` | Return full product details and stock. |
| `compare_products` | `product_ids: list[int]` (2 to 4) | Return a side-by-side dict of price, category, stock, key attributes. |
| `add_to_cart` | `product_id: int`, `quantity: int=1` | Reject quantity <= 0, unknown product, or quantity above stock. Merge with an existing line. |
| `remove_from_cart` | `product_id: int` | Remove the line; no error if absent, return the cart. |
| `view_cart` | none | Return items, line totals, grand total. |
| `place_order` | `confirmed: bool` | If `confirmed` is not true, return `{"status":"needs_confirmation", cart summary}`. If cart is empty, error. Re-check stock, decrement stock, create the order, clear the cart. |

`session_id` comes from the request and is injected by the app, never chosen by the LLM.

### Confirmation rule
The agent may only call `place_order(confirmed=true)` if the **latest user message** is an explicit
confirmation (e.g. "yes, place the order", "confirm"). The system prompt must say this, and the agent loop must
also enforce it in code: track whether the previous assistant turn asked for confirmation and the user then
agreed; otherwise force `confirmed=false`.

## 7. Agent loop (`agent/agent.py`)

1. Load recent conversation history for the session (keep last ~10 messages in memory or DB).
2. Call the LLM with the system prompt, history, and tool schemas.
3. If the response contains tool calls, validate args with Pydantic, run each tool, append tool results, call the LLM again.
4. Stop when the LLM returns a normal message or after `MAX_STEPS = 5` tool rounds.
5. Return `{reply, tool_calls: [{name, args, result_summary}], cart}`.
6. On any LLM or network error: log it, return a fallback reply plus keyword-search results if the user message looks like a search. Never raise a 500.
7. Tool errors (invalid args, out of stock) are returned to the LLM as structured error results so it can recover and explain to the user.

System prompt must: define the assistant as a shopping assistant for this catalog only, say never to invent
products or prices (only use tool results), require confirmation before ordering, and keep replies short.

## 8. API

- `GET /health` returns `{"status":"ok"}` (no LLM needed)
- `GET /products?query=&category=&max_price=` keyword/filter listing (no LLM needed)
- `GET /products/{id}`
- `GET /cart/{session_id}`
- `GET /orders/{order_id}`
- `POST /chat` body `{session_id, message}` returns `{reply, tool_calls, cart}`

FastAPI's auto OpenAPI docs must work at `/docs`, and every route has typed request/response models.

## 9. Tests (Pytest) — this is the evidence for the resume

Services (no LLM, fast):
- add to cart: normal, merge same product, quantity 0 or negative rejected, unknown product rejected, quantity above stock rejected
- remove from cart: existing, absent
- cart totals are correct (Decimal math)
- place order: empty cart rejected, `confirmed=false` returns needs_confirmation and changes nothing, `confirmed=true` creates order, decrements stock and clears the cart
- stock race: a second order for the last item fails cleanly
- out-of-stock product cannot be added

Retrieval:
- semantic search returns relevant items for a sample query; price and category filters apply; keyword fallback works when the index is missing

Agent (use a **fake/mock LLM** that returns scripted tool calls, no network):
- search then add to cart flow runs in the right order
- invalid tool args are handled and reported back, not crashed
- `place_order(confirmed=true)` is blocked in code when the user has not confirmed
- loop stops at `MAX_STEPS`
- LLM exception triggers the fallback reply (HTTP 200)

API:
- `/health`, `/products`, `/cart`, `/chat` (with mock LLM) return correct status codes and shapes

Add a short `TESTING.md` section or README table listing what each test group checks. After the final run,
save the real output of `pytest -q` into `docs/test-results.txt`. I will quote only what is actually there.

## 10. DevOps

- `Dockerfile` (slim Python image, non-root user, `uvicorn`), `docker-compose.yml` for app (+ optional Postgres profile)
- GitHub Actions: on push/PR run `ruff check` and `pytest` (mock LLM only, no secrets needed)
- `.env.example` with `GROQ_API_KEY`, `GROQ_MODEL`, `DATABASE_URL`

## 11. Build order (do one step, run tests, then continue)

1. Project scaffold, config, DB models, seed data, `/health`, `/products`
2. Catalog + CartService + InventoryService + OrderService with their Pytest tests
3. FAISS retrieval + keyword fallback + tests
4. Tool wrappers with Pydantic schemas + tests
5. Agent loop with mock-LLM tests, then the real Groq LLM wiring
6. `/chat` endpoint + API tests
7. Dockerfile, compose, CI workflow
8. README: what it is, architecture diagram (text or Mermaid), setup, example curl calls, example chat transcript, test table, limitations

After each step, tell me what you built and the exact commands to run it.

## 12. Definition of done

- `docker compose up` starts the API; `/docs` works
- With a valid `GROQ_API_KEY`, a chat like "find wireless headphones under 3000, add the cheapest to my cart, then order" works end to end, with a confirmation step before ordering
- Without a key, `/health`, `/products`, `/cart` still work and `/chat` returns the fallback
- `pytest` passes locally and in CI
- README states the limitations plainly (mock payments, small catalog, single-process demo)

## 13. Non-goals

Real payments, authentication/accounts, a frontend, multi-agent orchestration, scraping real stores, deployment to cloud.