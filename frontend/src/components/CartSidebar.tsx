import type { Cart } from "../types";
import { formatMoney } from "../format";
import { Icon } from "./Icon";

interface Props {
  cart: Cart | null;
  loading: boolean;
  busy: boolean;
  error: string;
  onRemove: (id: number) => void;
  onRefresh: () => void;
  onCheckout?: () => void;
}
export function CartSidebar({
  cart,
  loading,
  busy,
  error,
  onRemove,
  onRefresh,
  onCheckout,
}: Props) {
  const count = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  return (
    <aside className="panel cart-panel" aria-labelledby="cart-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">YOUR PICKS</p>
          <h2 id="cart-title">
            Shopping bag <span className="count-badge">{count}</span>
          </h2>
        </div>
        <button
          className="icon-button"
          aria-label="Refresh cart"
          onClick={onRefresh}
          disabled={busy || loading}
        >
          <Icon name="refresh" size={18} />
        </button>
      </div>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      {loading && (
        <p className="quiet-state" role="status">
          Refreshing your bag…
        </p>
      )}
      {!loading && !cart && !error && (
        <p className="quiet-state">Your bag is not available yet.</p>
      )}
      {!loading &&
        cart &&
        (cart.items.length === 0 ? (
          <div className="cart-empty">
            <span className="empty-icon">
              <Icon name="bag" size={30} />
            </span>
            <h3>Room for a good find</h3>
            <p>Add something from the catalog, or let your assistant help.</p>
          </div>
        ) : (
          <>
            <ul className="cart-items">
              {cart.items.map((item) => (
                <li key={item.product_id}>
                  <div className="cart-item-heading">
                    <h3>{item.name}</h3>
                    <button
                      className="icon-button"
                      aria-label={`Remove ${item.name}`}
                      disabled={busy}
                      onClick={() => onRemove(item.product_id)}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                  <p>
                    {item.quantity} × {formatMoney(item.unit_price)}{" "}
                    <strong>{formatMoney(item.line_total)}</strong>
                  </p>
                </li>
              ))}
            </ul>
            <div className="cart-total">
              <span>Total</span>
              <strong>{formatMoney(cart.grand_total)}</strong>
            </div>
            {onCheckout && (
              <button
                className="button button-primary checkout-button"
                disabled={busy}
                onClick={onCheckout}
              >
                Review mock order
              </button>
            )}
            <p className="panel-footnote">
              Your assistant will ask you to confirm before placing a mock
              order.
            </p>
          </>
        ))}
      <div className="cart-note">
        <Icon name="check" size={17} />
        <span>No real charges. No real deliveries.</span>
      </div>
    </aside>
  );
}
