import { useCallback, useEffect, useState } from "react";
import { errorMessage, getProducts, isCancelled } from "../api/client";
import type { Product, ProductFilters } from "../types";

const EMPTY_FILTERS: ProductFilters = {
  query: "",
  category: "",
  max_price: "",
};
export function useProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getProducts(filters, controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        setProducts(items);
        if (!filters.query && !filters.category && !filters.max_price)
          setCatalog(items);
      })
      .catch((e) => {
        if (!controller.signal.aborted && !isCancelled(e))
          setError(errorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, revision]);
  return {
    products,
    catalog,
    categories: [...new Set(catalog.map((p) => p.category))].sort(),
    loading,
    error,
    search: setFilters,
    refresh,
  };
}
