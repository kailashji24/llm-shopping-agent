import os
from decimal import Decimal

import numpy as np
import pytest

from app.models import Product
from app.services.retrieval import RetrievalService


class FixtureEncoder:
    """Deterministic vectors test FAISS plumbing, not learned semantic relevance."""

    def encode(self, texts, **kwargs):
        vectors = []
        for text in texts:
            text = text.lower()
            vector = np.array(
                [
                    float(any(word in text for word in words))
                    for words in [
                        ["headphone", "earbud", "headset", "audio"],
                        ["laptop", "computer"],
                        ["backpack", "bag"],
                        ["bottle", "flask", "drink"],
                        ["keyboard", "typing"],
                    ]
                ]
                + [0.1],
                dtype="float32",
            )
            vectors.append(vector / np.linalg.norm(vector))
        return np.array(vectors)


def test_faiss_search_and_filters(db, settings):
    service = RetrievalService(settings, FixtureEncoder())
    service.build(db)
    results = service.search(db, "audio", Decimal("3000"), "headphones", 3)
    assert len(results) == 3
    assert all(p.category == "headphones" and p.price <= 3000 for p in results)
    assert service.search(db, "audio", Decimal("1")) == []


def test_saved_index_loads(db, settings):
    RetrievalService(settings, FixtureEncoder()).build(db)
    service = RetrievalService(settings, FixtureEncoder())
    assert service.load(db)
    assert service.search(db, "typing", limit=1)[0].category == "keyboards"


def test_missing_index_fallback(db, settings):
    service = RetrievalService(settings, FixtureEncoder())
    assert service.search(db, "wireless", Decimal("3000"), "headphones")
    assert service.index is None


def test_stale_index_falls_back(db, settings):
    service = RetrievalService(settings, FixtureEncoder())
    service.build(db)
    db.get(Product, 1).description = "A new uniquequartz product description"
    db.commit()
    assert service.search(db, "uniquequartz")[0].id == 1


def test_corrupt_index_fallback(db, settings):
    RetrievalService(settings, FixtureEncoder()).build(db)
    (settings.retrieval_dir / "products.faiss").write_bytes(b"corrupt")
    assert RetrievalService(settings, FixtureEncoder()).search(db, "wireless")


def test_encoder_failure_falls_back(db, settings):
    class BrokenEncoder:
        def encode(self, *args, **kwargs):
            raise RuntimeError("model not available")

    RetrievalService(settings, FixtureEncoder()).build(db)
    assert RetrievalService(settings, BrokenEncoder()).search(db, "wireless")


@pytest.mark.semantic
@pytest.mark.skipif(
    os.environ.get("RUN_SEMANTIC_TESTS") != "1",
    reason="Set RUN_SEMANTIC_TESTS=1 for real MiniLM retrieval",
)
def test_real_minilm_relevance(db, settings):
    service = RetrievalService(settings)
    service.build(db, allow_download=True)
    results = service.search(db, "something to keep my drinking water cold", limit=3)
    assert results[0].category == "water bottles"
    assert sum(p.category == "water bottles" for p in results) >= 2
    filtered = service.search(
        db, "something to keep my drinking water cold", category="water bottles", limit=3
    )
    assert len(filtered) == 3
    assert all(p.category == "water bottles" for p in filtered)
    results = service.search(db, "wireless listening to music", Decimal("3000"), "headphones")
    assert results
    assert all(p.category == "headphones" and p.price <= 3000 for p in results)
