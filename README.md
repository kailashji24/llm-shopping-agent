# LLM Shopping Agent

Aisle is a responsive shopping demo with a React frontend and a FastAPI backend.
Browse a fictional catalog of 30 products priced in INR, or ask the shopping
assistant to search, compare products, and update your cart. Python services
validate stock and require explicit confirmation before recording a mock order.
The demo collects no payment and ships nothing.

## Quick start

With Docker Compose installed, run this command from the repository root.

```sh
docker compose up --build -d
```

Open [Aisle](http://localhost:3000/) to browse products and try the cart.
[Swagger UI](http://localhost:8000/docs) documents the API. The catalog, cart and
chat fallback work without credentials. To enable live shopping chat, set
`GROQ_API_KEY` in a local `.env` file using `.env.example` as a template, then
recreate the backend with `docker compose up -d app`.

The local test run passed 32 frontend tests and 92 backend tests. The Docker
smoke test exercised catalog filtering, cart changes and keyless chat fallback.
The live Groq checkout still requires verification with a configured key.

## Architecture

```mermaid
flowchart TD
    Client[Client or Swagger UI] --> API[FastAPI]
    API --> Agent[Bounded LangChain tool loop / Groq]
    Agent --> Tools[Pydantic-validated tools]
    Tools --> Catalog[Catalog + optional MiniLM / FAISS]
    Tools --> Services[Cart / inventory / mock orders]
    API --> Services
    Catalog --> DB[(SQLite or PostgreSQL)]
    Services --> DB
    Agent --> Guard[Confirmation guard]
    Guard --> Services
```

The LLM has no SQL or arbitrary-code tool. Services own prices, totals, quantities,
stock updates, and order records. Prices are `Decimal` in Python and fixed-scale
`Numeric(12, 2)` columns; JSON encodes amounts as strings.

Seven tools are available: `search_products`, `get_product`, `compare_products`,
`add_to_cart`, `remove_from_cart`, `view_cart`, and `place_order`.

The loop permits five tool rounds and at most eight calls per round. Tool errors are
returned as JSON. A model error or missing key returns HTTP 200 with a fallback reply,
keyword matches, tool results already produced, and the current cart.

## Run locally (PowerShell)

Use Python 3.11 or newer. This checkout already has an isolated Python 3.12 environment.

```powershell
cd D:\Projects\llm-shopping-agent
# For a fresh checkout with Python 3.11+ on PATH:
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

For the existing prepared checkout, just run the final `uvicorn` command. Open
[API documentation](http://localhost:8000/docs) or [health](http://localhost:8000/health).
Run commands from the repository root so relative database/cache paths resolve consistently.

To enable the LLM, set `GROQ_API_KEY` in your local `.env` or environment, then restart
the server. Never commit the key. `GROQ_MODEL` defaults to `llama-3.3-70b-versatile`;
`llama-3.1-8b-instant` can be configured instead. Provider model availability can change.
The Groq client uses a 15-second request timeout and no automatic retries.

The real Groq adapter and schemas are tested without network calls. A live Groq
conversation has **not** been verified with an actual API key in this build.

## Semantic retrieval

The API starts without an embedding download. To enable semantic tool search:

```powershell
.\.venv\Scripts\python.exe -m app.services.retrieval
```

This explicitly downloads `sentence-transformers/all-MiniLM-L6-v2`, encodes product
names and descriptions with normalized embeddings, and saves an inner-product FAISS
index plus a JSON manifest under `runtime/retrieval`. The model cache defaults to
`runtime/huggingface/hub`; both paths are configurable in `.env.example`.

Tool searches rank the whole small catalog, then apply price/category filters and the
requested limit. Prices and stock always come from the database. A missing, stale,
corrupt, or unusable index falls back to keyword search. API requests use only locally
cached model files. `/products` deliberately always uses keyword/filter search.

Semantic ranking is approximate: in the real-model test, a cold-water query ranked an
insulated bottle first but also included a water-resistant backpack. Category filters
remove such cross-category matches. No general retrieval-accuracy benchmark is claimed.

## Confirmation and transactions

1. An order tool call without valid approval returns the cart and `needs_confirmation`.
2. The application writes the confirmation question itself, showing items and total.
3. Only an explicit response such as `confirm` or `yes, place the order` on the
   immediately next turn can authorize that cart. The LLM's `confirmed=true` is
   otherwise forced to `false`.
4. Approval is bound to product IDs, quantities, and current prices. Any intervening
   cart edit, price change, unrelated turn, or session change requires fresh approval.
5. Checkout rechecks stock, conditionally decrements it, snapshots order-line prices,
   and clears the cart in one transaction. Any failure rolls everything back.

The application stops the tool loop immediately after asking for confirmation or
creating an order. Approval cannot be replayed to order a new cart. Stock is not
reserved by adding to a cart: another shopper can buy it before checkout.

## API

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Liveness without the LLM |
| `GET /products?query=&category=&max_price=` | Keyword search and filters |
| `GET /products/{id}` | Product details and stock |
| `GET /cart/{session_id}` | Cart and exact totals |
| `POST /cart/{session_id}/items` | Add/merge a product without the LLM |
| `DELETE /cart/{session_id}/items/{product_id}` | Remove a line without the LLM |
| `GET /orders/{order_id}` | Read a mock order |
| `POST /chat` | Chat reply, tool traces, current cart, and fallback products |

Session IDs contain 1–100 letters, digits, underscores, or hyphens. They are injected
into tools by the app. They are identifiers, **not authentication**.

PowerShell examples (use `curl.exe`, not the legacy PowerShell `curl` alias):

```powershell
curl.exe http://localhost:8000/health
curl.exe "http://localhost:8000/products?query=wireless&category=headphones&max_price=3000"
curl.exe http://localhost:8000/cart/demo

# Using Invoke-RestMethod avoids shell-dependent quoting of JSON.
$body = @{ product_id = 1; quantity = 1 } | ConvertTo-Json
Invoke-RestMethod http://localhost:8000/cart/demo/items -Method Post -ContentType application/json -Body $body
$chat = @{ session_id = 'demo'; message = 'find wireless headphones under 3000, add the cheapest to my cart, then order' } | ConvertTo-Json
Invoke-RestMethod http://localhost:8000/chat -Method Post -ContentType application/json -Body $chat
$confirm = @{ session_id = 'demo'; message = 'yes, place the order' } | ConvertTo-Json
Invoke-RestMethod http://localhost:8000/chat -Method Post -ContentType application/json -Body $confirm
```

Equivalent POST in a POSIX shell:

```sh
curl -X POST http://localhost:8000/chat -H 'Content-Type: application/json' \
  -d '{"session_id":"demo","message":"find wireless headphones under 3000"}'
```

## Example flow

This is the flow exercised by a **scripted fake LLM** in `test_end_to_end_mock_order`,
not a captured live Groq transcript. It starts with an empty cart and seeded stock:

```text
User: find wireless headphones under 3000, add the cheapest to my cart, then order
Tools: search_products -> add_to_cart(product_id=1) -> place_order
Assistant: Mock order: 1 x AirBeat Lite (INR 1499.00). Total INR 1499.00.
           Confirm this order? Reply 'yes, place the order' or 'confirm'.
User: yes, place the order
Assistant: Mock order #1 confirmed. Total INR 1499.00. No payment was taken.
```

Actual order IDs depend on stored orders; live model wording and tool choices can differ.
With no key, chat returns the fallback instead and does not interpret cart-edit requests.
Use the direct cart endpoints in that mode.

## Docker

```powershell
docker compose up --build -d
docker compose ps
docker compose logs app
# Optional: build semantic index inside the container's persistent volume
docker compose exec app python -m app.services.retrieval
docker compose down
```

The image uses a non-root user and CPU-only PyTorch. Compose binds port 8000 only on
localhost and persists SQLite, the index, and model cache in the `shopping-data` volume.
`docker compose down` keeps data. The image includes large ML dependencies; first builds
and model downloads need network access. The healthcheck probes `/health`.

Optional PostgreSQL profile (local demo credentials only):

```powershell
docker compose --profile postgres up -d --wait postgres
$env:DATABASE_URL = 'postgresql+psycopg://shopping:local-demo-only@postgres:5432/shopping'
docker compose --profile postgres up --build -d app
# Later, remove the shell override to use SQLite again:
Remove-Item Env:DATABASE_URL
```

Set `POSTGRES_PASSWORD` and the URL consistently when changing the local password.
PostgreSQL has no published host port. Ordinary `postgresql://` URLs are normalized to
the psycopg driver. The automated service suite runs on SQLite; PostgreSQL behavior is
not claimed as tested unless a separate integration run is recorded.

## Tests and evidence

```powershell
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\python.exe -m pytest -q
# Include the real MiniLM relevance test (first run downloads the model):
$env:RUN_SEMANTIC_TESTS = '1'
.\.venv\Scripts\python.exe -m pytest -q
Remove-Item Env:RUN_SEMANTIC_TESTS
```

See [TESTING.md](TESTING.md) for the test groups. `docs/test-results.txt` contains the
actual final pytest output; `docs/build-step-1.txt` through `build-step-8.txt` record
the staged builds. `docs/semantic-test-results.txt` records the explicit real-model
retrieval test. Quote those outputs rather than inventing counts or performance numbers.

GitHub Actions is configured for Ruff and the offline/mock pytest suite on push and
pull request. The workflow has not been executed on GitHub as part of this local build.

## Scope and limitations

- Fictional catalog and mock orders only; no payments, merchant APIs, shipping,
  or authentication. Anyone who knows a session/order ID can read its demo data.
- Single-process demo. Chat turns are serialized; recent history (last 10 user/assistant
  messages) and pending confirmations are in memory for at most 1,000 sessions. Restart
  or eviction loses history and approval; carts/orders remain in the database. Use one worker.
- Process locks serialize cart writes. Conditional stock updates prevent overselling;
  the concurrency test covers competing sessions in one process, not distributed workers.
- No production migrations, distributed sessions, rate limiting, or durable idempotency keys.
  Repeated direct add-to-cart requests add quantity again.
- Approval phrases are deliberately conservative and English-only. Other wording prompts
  for confirmation again. An LLM can still phrase a reply inaccurately; database state and
  tool traces are the authoritative action record.
- Retrieval and keyword matching are simple and approximate; there is no benchmark of
  live model reliability, throughput, latency, or retrieval precision.
- Dependency ranges are bounded in `pyproject.toml`, but there is no cross-platform lockfile.

Implementation references: [LangChain Groq tool binding](https://reference.langchain.com/python/langchain-groq/chat_models/ChatGroq/bind_tools)
and [SentenceTransformer encoding](https://www.sbert.net/docs/package_reference/sentence_transformer/model.html).

## Web frontend: Aisle

`frontend/` is a React 19 + TypeScript + Vite single-page application, styled with
Tailwind CSS and custom CSS. It uses React hooks without a UI kit or state library.
All product, cart, order, and assistant-response content comes from the backend.
Category icons are decorative, not product photographs. Test fixtures live only in tests.

The desktop workspace has a catalog, main chat panel, and shopping bag. On phone widths,
the chat, catalog, and bag stack vertically. Inputs have labels, focus is visible,
the conversation uses an aria-live log, and reduced-motion preferences are respected.

### Start both services with Docker

```powershell
cd D:\Projects\llm-shopping-agent
docker compose up --build -d
```

Open [the shopping frontend](http://localhost:3000), or
[backend Swagger docs](http://localhost:8000/docs). Both ports bind only to localhost.
The frontend image builds Vite assets and serves them with nginx. `/api/*` is proxied to
the backend in the Compose network; browsers never need to resolve the container name.
The proxy does not retry upstream mutations. `docker compose down` stops both services.

### Local development

Use Node.js 22.12+ (Node 24 is used in the Docker builder and CI) and Python 3.11+.

```powershell
# Terminal 1: repository root; stop Docker first if it is using port 8000.
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
# Terminal 2:
cd frontend
npm ci
# Optional: copy .env.example to .env and change VITE_API_URL.
npm run dev
```

Open `http://localhost:5173`, using **localhost**, not `127.0.0.1`: these are different
browser origins. `VITE_API_URL` defaults to `http://localhost:8000` in development.
Vite reads it at startup/build time, so restart Vite or rebuild Docker after changing it.
Never put `GROQ_API_KEY` into a `VITE_*` variable: those values are public browser code.

The only backend functional addition is CORS: `FRONTEND_ORIGIN` defaults to
`http://localhost:5173`. Exactly one configured HTTP(S) origin is allowed; wildcard
and path values are rejected. Allowed methods are GET, POST, and DELETE, with the
Content-Type header. No credentials are enabled. Six CORS tests were added; shopping,
order, and agent semantics were not changed. Compose's same-origin proxy does not need
CORS, while Vite's direct API requests do.

### Confirmation and fallback contracts

- A confirmation card is shown only when a `tool_calls` entry has `name: "place_order"`
  and `result_summary.status: "needs_confirmation"`. Its items and total come from
  `result_summary.cart`. Assistant prose alone does not create an approval card.
- Confirm sends `{session_id, message: "yes, place the order"}` to `/chat`. Cancel sends
  `{session_id, message: "cancel"}`. There is no direct checkout request from the browser.
- The bag's **Review mock order** button asks the assistant to review the cart and request
  confirmation. A search/add request does not automatically authorize or initiate checkout.
- A completed-order card uses a `place_order` result with `status: "confirmed"`. Order
  lines contain product IDs, quantities, and unit prices; names are resolved from earlier
  API catalog/cart data, or shown honestly as `Product #ID` when unavailable.
- Old confirmation controls are deactivated after another message or a cart edit. The
  backend remains the authority and independently rechecks approval and cart contents.
- The backend has no explicit fallback flag. The UI checks its fixed reply prefix,
  `The shopping AI is unavailable.`, or nonempty `fallback_products`. This also handles
  fallback replies with zero matches. Changing that backend prefix requires updating
  `frontend/src/response.ts` until an explicit mode field is introduced.

The session UUID is stored in localStorage. Storage errors fall back to an in-memory
session with a visible notice. **New session** replaces the ID and clears the visible
chat/cart; it does not delete previous server-side carts or orders. Chat messages are
not persisted across reloads, while the cart is fetched again for the saved session.

The API client validates successful response shapes, renders readable failures, and
times out after 90 seconds (health: 5 seconds). It never automatically retries a mutation.
A timeout can leave the result uncertain; refresh the bag before repeating an action.
Actions are serialized within a tab and late cart reads cannot overwrite newer results.

### Short demo script

Without a Groq key:

1. Search the catalog for `wireless`, choose `headphones`, and set a maximum of `3000`.
2. Add an in-stock product and check the bag's quantity and total.
3. Ask the assistant for headphones. Observe the calm fallback notice and keyword matches.
4. Remove the item, then click **New session** to start a fresh conversation.

With a valid backend `GROQ_API_KEY` and a restarted backend:

1. Send `find wireless headphones under 3000, add the cheapest to my cart`.
2. Expand **Agent steps** to inspect actual tool names, arguments, and result summaries.
3. Click **Review mock order** and inspect the confirmation card.
4. Click **Confirm order**. Inspect the mock-order ID, items, and total.
5. For the cancellation path, start another review and choose **Cancel** instead.

Live provider choices are nondeterministic. Confirmation/order UI is verified with scripted
responses in tests; a real-key Groq checkout has not been verified in this build.

### Screenshots

These screenshots show actual local API data, not a fabricated conversation.

![Desktop shopping workspace](docs/frontend-desktop.jpg)

![Phone layout](docs/frontend-mobile.jpg)

### Frontend verification

```powershell
cd frontend
npm run lint
npm test
npm run build
cd ..
$env:RUN_SEMANTIC_TESTS = '1'
.\.venv\Scripts\python.exe -m pytest -q
```

`docs/frontend-test-results.txt` contains the final command output. Stage logs are in
`docs/frontend-step-*.txt`. Frontend tests use Vitest + React Testing Library and mock
fetch; they make no requests to a real backend. They cover HTTP errors/timeouts, stock
badges, filters, cart display/actions, chat, tool traces, confirmation/cancellation,
mock-order summaries, fallback responses, session reset, and stale-response protection.
The CI workflow now includes the same frontend lint/test/build commands; hosted CI has
not been executed as part of this local work.

Limitations remain: fictional catalog, mock orders/payments, no authentication,
single-process backend, no cross-tab action lock, and no guaranteed live model behavior.
Fallback keyword matches do not parse a budget from chat text: use the catalog's explicit
category and price filters when the AI is unavailable. Browser reload loses pending UI
confirmation controls; request a fresh review rather than reconstructing approval locally.
