import { useState } from "react";
import type { FormEvent } from "react";
import type { Product, ProductFilters } from "../types";
import { ProductCard } from "./ProductCard";
import { Icon } from "./Icon";

interface Props {
  products: Product[];
  categories: string[];
  loading: boolean;
  error: string;
  disabled: boolean;
  onSearch: (filters: ProductFilters) => void;
  onAdd: (id: number) => void;
  onRetry: () => void;
}
export function ProductGrid({
  products,
  categories,
  loading,
  error,
  disabled,
  onSearch,
  onAdd,
  onRetry,
}: Props) {
  const [filters, setFilters] = useState({
    query: "",
    category: "",
    max_price: "",
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    onSearch({ ...filters });
  }
  return (
    <section className="panel catalog-panel" aria-labelledby="catalog-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">THE CATALOG</p>
          <h2 id="catalog-title">A little of everything</h2>
        </div>
        <span
          className="count-badge"
          aria-label={`${products.length} products`}
        >
          {loading ? "…" : products.length}
        </span>
      </div>
      <form onSubmit={submit} className="filter-form">
        <label htmlFor="product-search">Search products</label>
        <div className="search-field">
          <Icon name="search" size={18} />
          <input
            id="product-search"
            value={filters.query}
            maxLength={500}
            placeholder="Headphones, backpacks…"
            onChange={(e) => setFilters({ ...filters, query: e.target.value })}
          />
        </div>
        <div className="filter-row">
          <div>
            <label htmlFor="category">Category</label>
            <select
              id="category"
              value={filters.category}
              onChange={(e) =>
                setFilters({ ...filters, category: e.target.value })
              }
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="max-price">Max price (₹)</label>
            <input
              id="max-price"
              type="number"
              min="0"
              step="0.01"
              value={filters.max_price}
              placeholder="No limit"
              onChange={(e) =>
                setFilters({ ...filters, max_price: e.target.value })
              }
            />
          </div>
        </div>
        <button
          className="button filter-button"
          type="submit"
          disabled={loading}
        >
          Search catalog
        </button>
      </form>
      <div className="product-list" aria-busy={loading}>
        {error ? (
          <div className="error-box" role="alert">
            <p>{error}</p>
            <button className="text-button" onClick={onRetry}>
              Retry catalog
            </button>
          </div>
        ) : loading ? (
          <p className="quiet-state" role="status">
            Loading the catalog…
          </p>
        ) : products.length === 0 ? (
          <div className="quiet-state">
            <Icon name="search" size={28} />
            <h3>No matches this time</h3>
            <p>Try a different keyword or a higher budget.</p>
          </div>
        ) : (
          products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onAdd={onAdd}
              disabled={disabled}
            />
          ))
        )}
      </div>
      <p className="panel-footnote">Browse and add items without the AI.</p>
    </section>
  );
}
