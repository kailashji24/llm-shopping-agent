import type { Product } from "../types";
import { formatMoney } from "../format";
import { Icon } from "./Icon";

export function ProductCard({
  product,
  onAdd,
  disabled = false,
}: {
  product: Product;
  onAdd: (id: number) => void;
  disabled?: boolean;
}) {
  const stock =
    product.stock === 0
      ? "Out of stock"
      : product.stock <= 3
        ? `Low stock · ${product.stock} left`
        : "In stock";
  return (
    <article className="product-card">
      <div className="product-top">
        <span
          className={`category-icon category-${product.category.replaceAll(" ", "-")}`}
        >
          <Icon name={product.category} size={24} />
        </span>
        <span
          className={`stock ${product.stock === 0 ? "stock-out" : product.stock <= 3 ? "stock-low" : ""}`}
        >
          {stock}
        </span>
      </div>
      <p className="eyebrow capitalize">{product.category}</p>
      <h3>{product.name}</h3>
      <p className="product-description">{product.description}</p>
      <div className="product-bottom">
        <strong>{formatMoney(product.price)}</strong>
        <button
          className="button button-small"
          onClick={() => onAdd(product.id)}
          disabled={disabled || product.stock === 0}
          aria-label={`Add ${product.name} to cart`}
        >
          <Icon name="plus" size={16} /> Add
        </button>
      </div>
    </article>
  );
}
