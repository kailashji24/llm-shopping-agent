"""Optional local FAISS index. Build explicitly; API requests never download a model."""

import hashlib
import json
import logging
from threading import RLock

import numpy as np
from sqlalchemy import select

from app.config import Settings
from app.db import init_db, make_engine, session_factory
from app.models import Product
from app.services.catalog import search_products

logger = logging.getLogger(__name__)


class RetrievalService:
    def __init__(self, settings: Settings, encoder=None):
        self.settings = settings
        self.encoder = encoder
        self.index = None
        self.ids = []
        self.fingerprint = None
        self.lock = RLock()

    def _catalog(self, db):
        products = list(db.scalars(select(Product).order_by(Product.id)))
        texts = [f"{p.name}. {p.description}" for p in products]
        ids = [p.id for p in products]
        fingerprint = hashlib.sha256(
            json.dumps([self.settings.embedding_model, ids, texts], ensure_ascii=False).encode()
        ).hexdigest()
        return products, texts, ids, fingerprint

    def _encoder(self, allow_download=False):
        if self.encoder is None:
            from sentence_transformers import SentenceTransformer

            self.encoder = SentenceTransformer(
                self.settings.embedding_model,
                local_files_only=not allow_download,
                device="cpu",
                cache_folder=str(self.settings.embedding_cache_dir),
            )
        return self.encoder

    def _encode(self, texts, allow_download=False):
        return np.asarray(
            self._encoder(allow_download).encode(
                texts, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False
            ),
            dtype="float32",
        )

    def build(self, db, allow_download=False):
        import faiss

        with self.lock:
            _, texts, self.ids, self.fingerprint = self._catalog(db)
            if not texts:
                raise ValueError("Cannot index an empty catalog")
            vectors = self._encode(texts, allow_download)
            self.index = faiss.IndexFlatIP(vectors.shape[1])
            self.index.add(vectors)
            directory = self.settings.retrieval_dir
            directory.mkdir(parents=True, exist_ok=True)
            index_path = directory / "products.faiss"
            faiss.write_index(self.index, str(index_path))
            metadata = {
                "ids": self.ids,
                "fingerprint": self.fingerprint,
                "sha256": hashlib.sha256(index_path.read_bytes()).hexdigest(),
            }
            (directory / "products.json").write_text(json.dumps(metadata), encoding="utf-8")

    def load(self, db) -> bool:
        import faiss

        directory = self.settings.retrieval_dir
        metadata = json.loads((directory / "products.json").read_text(encoding="utf-8"))
        _, _, ids, fingerprint = self._catalog(db)
        index_path = directory / "products.faiss"
        if metadata["fingerprint"] != fingerprint or metadata["ids"] != ids:
            return False
        if hashlib.sha256(index_path.read_bytes()).hexdigest() != metadata["sha256"]:
            return False
        index = faiss.read_index(str(index_path))
        if index.ntotal != len(ids):
            return False
        self.index, self.ids, self.fingerprint = index, ids, fingerprint
        return True

    def search(self, db, query, max_price=None, category=None, limit=5):
        if query.strip():
            try:
                with self.lock:
                    _, _, _, current = self._catalog(db)
                    if self.index is None or current != self.fingerprint:
                        if not self.load(db):
                            raise ValueError("Index is stale")
                    _, positions = self.index.search(self._encode([query]), len(self.ids))
                    results = []
                    for position in positions[0]:
                        if position < 0:
                            continue
                        product = db.get(Product, self.ids[int(position)])
                        if product is None:
                            continue
                        if max_price is not None and product.price > max_price:
                            continue
                        if category and product.category != category.lower():
                            continue
                        results.append(product)
                        if len(results) == limit:
                            break
                    return results
            except Exception as exc:
                # Model/cache/index errors are optional-retrieval failures, not API failures.
                logger.info(
                    "Semantic retrieval unavailable (%s); using keywords", type(exc).__name__
                )
        return search_products(db, query, category, max_price, limit)


def main():
    settings = Settings()
    engine = make_engine(settings.database_url)
    init_db(engine, settings.seed_file)
    try:
        with session_factory(engine)() as db:
            service = RetrievalService(settings)
            service.build(db, allow_download=True)
            print(f"Indexed {len(service.ids)} products in {settings.retrieval_dir}")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
