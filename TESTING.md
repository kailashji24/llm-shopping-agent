# Test coverage and reproducible evidence

Run commands from the repository root with the prepared `.venv`.

| Test file | What it checks |
| --- | --- |
| `test_catalog_api.py` | Health, OpenAPI/docs, 30 products across five categories, filters, unknown IDs, seed idempotence |
| `test_config_db.py` | Environment configuration, secret masking, PostgreSQL URL/driver conversion, DB stock constraint |
| `test_services.py` | Merge/add/remove, invalid quantities and stock, session separation, Decimal totals, atomic order creation/rollback, stale-cart approval, sequential and concurrent last-item competition |
| `test_retrieval.py` | Real FAISS with deterministic fixture vectors; saved-index loading; price/category filters; stale/missing/corrupt index and encoder fallback; one optional real-MiniLM relevance test |
| `test_tools.py` | All seven tool schemas, JSON serialization, argument validation, injected-session protection, comparison and structured errors |
| `test_agent.py` | Scripted search/add flow, confirmation and replay guards, altered price/cart, session isolation, malformed arguments, bounded tool batches/rounds/history, missing-key/network fallback, actual-state reporting after partial work, Groq schema binding |
| `test_chat_api.py` | HTTP response shapes, full scripted mock checkout, keyless cart endpoints, input errors, HTTP 200 on model failure |

Fast, network-independent suite (one explicitly skipped real-model test):

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

Full local suite including real learned embeddings:

```powershell
$env:RUN_SEMANTIC_TESTS = '1'
.\.venv\Scripts\python.exe -m pytest -q 2>&1 | Tee-Object docs/test-results.txt
Remove-Item Env:RUN_SEMANTIC_TESTS
```

The real-model test checks a relevant first result and at least two water bottles among
three results for a cold-water query, plus category/price filtering. It is a regression
check on this sample catalog, not evidence of general retrieval accuracy. The fixture
encoder tests measure FAISS plumbing only and must not be described as semantic-model evidence.

The fake LLM scripts tool choices; its passing end-to-end test does not establish that
Groq always selects those tools correctly. Live Groq, hosted GitHub Actions, and a
production deployment are separate validation tasks, not claims supported by pytest.

Stage logs are historical snapshots, so their test counts increase as the project grows.
The final `docs/test-results.txt` is the source of truth for the final local suite.
