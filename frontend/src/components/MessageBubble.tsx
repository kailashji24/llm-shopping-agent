import type { Message } from "../types";
import { confirmedOrder, confirmationCart, isFallback } from "../response";
import { AgentSteps } from "./AgentSteps";
import { ConfirmCard } from "./ConfirmCard";
import { OrderSummary } from "./OrderSummary";
import { FallbackNotice } from "./FallbackNotice";
import { ProductCard } from "./ProductCard";
import { Icon } from "./Icon";

interface Props {
  message: Message;
  activeConfirmation: boolean;
  busy: boolean;
  names: Record<number, string>;
  onSend: (text: string) => void;
  onAdd: (id: number) => void;
}
export function MessageBubble({
  message,
  activeConfirmation,
  busy,
  names,
  onSend,
  onAdd,
}: Props) {
  const response = message.response;
  const confirmation = response ? confirmationCart(response) : null;
  const order = response ? confirmedOrder(response) : null;
  return (
    <article
      className={`message message-${message.role}`}
      aria-label={`${message.role === "user" ? "You" : "Assistant"} message`}
    >
      {message.role === "assistant" && (
        <span className="assistant-avatar">
          <Icon name="spark" size={16} />
        </span>
      )}
      <div className="message-content">
        <div className="message-author">
          {message.role === "user" ? "You" : "Aisle assistant"}
        </div>
        <div className="message-text">{message.text}</div>
        {response && (
          <>
            <AgentSteps calls={response.tool_calls} />
            {confirmation && (
              <ConfirmCard
                cart={confirmation}
                active={activeConfirmation}
                busy={busy}
                onConfirm={() => onSend("yes, place the order")}
                onCancel={() => onSend("cancel")}
              />
            )}
            {order && <OrderSummary order={order} names={names} />}
            {isFallback(response) && (
              <>
                <FallbackNotice />
                <div className="fallback-products">
                  {response.fallback_products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onAdd={onAdd}
                      disabled={busy}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </article>
  );
}
