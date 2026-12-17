import type { Cart } from "../types";
import { formatMoney } from "../format";
import { Icon } from "./Icon";

export function ConfirmCard({
  cart,
  active,
  busy,
  onConfirm,
  onCancel,
}: {
  cart: Cart;
  active: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <section className="confirmation-card" aria-label="Order confirmation">
      <div className="confirmation-heading">
        <Icon name="bag" />
        <h3>Ready to make it a mock order?</h3>
      </div>
      <p>Please review your items before confirming.</p>
      <ul>
        {cart.items.map((item) => (
          <li key={item.product_id}>
            <span>
              {item.quantity} × {item.name}
            </span>
            <strong>{formatMoney(item.line_total)}</strong>
          </li>
        ))}
      </ul>
      <div className="confirmation-total">
        <span>Total</span>
        <strong>{formatMoney(cart.grand_total)}</strong>
      </div>
      {active ? (
        <div className="confirmation-actions">
          <button
            className="button button-primary"
            disabled={busy}
            onClick={onConfirm}
          >
            Confirm order
          </button>
          <button className="button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : (
        <p className="confirmation-expired">
          This review is no longer active. Use “Review mock order” for a fresh
          confirmation.
        </p>
      )}
      <p className="fine-print">Mock order only. No payment will be taken.</p>
    </section>
  );
}
