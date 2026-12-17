import type { Order } from "../types";
import { formatMoney } from "../format";
import { Icon } from "./Icon";

export function OrderSummary({
  order,
  names,
}: {
  order: Order;
  names: Record<number, string>;
}) {
  return (
    <section className="order-summary" aria-label={`Mock order ${order.id}`}>
      <div className="confirmation-heading">
        <Icon name="check" />
        <h3>Mock order #{order.id} confirmed</h3>
      </div>
      <ul>
        {order.items.map((item) => (
          <li key={item.product_id}>
            <span>
              {item.quantity} ×{" "}
              {names[item.product_id] || `Product #${item.product_id}`}
            </span>
            <span>{formatMoney(item.unit_price)} each</span>
          </li>
        ))}
      </ul>
      <div className="confirmation-total">
        <span>Order total</span>
        <strong>{formatMoney(order.total)}</strong>
      </div>
      <p className="fine-print">
        This is a mock order. No payment was taken and no items will be shipped.
      </p>
    </section>
  );
}
