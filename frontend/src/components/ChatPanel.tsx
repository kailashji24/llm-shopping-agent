import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Message, Product } from "../types";
import { MessageBubble } from "./MessageBubble";
import { Icon } from "./Icon";

interface Props {
  messages: Message[];
  pending: boolean;
  busy: boolean;
  error: string;
  confirmationId: string | null;
  catalog: Product[];
  onSend: (message: string) => Promise<boolean>;
  onAdd: (id: number) => void;
}
export function ChatPanel({
  messages,
  pending,
  busy,
  error,
  confirmationId,
  catalog,
  onSend,
  onAdd,
}: Props) {
  const [draft, setDraft] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = scroll.current;
    if (!container) return;
    const latest = container.querySelector<HTMLElement>(
      ".message:last-of-type",
    );
    // Keep the new reply's notice/confirmation visible, even when product cards are long.
    container.scrollTop = pending
      ? container.scrollHeight
      : latest
        ? latest.offsetTop - 12
        : 0;
  }, [messages, pending, error]);
  const names: Record<number, string> = Object.fromEntries(
    catalog.map((product) => [product.id, product.name]),
  );
  for (const message of messages)
    for (const item of message.response?.cart.items || [])
      names[item.product_id] = item.name;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || busy) return;
    const text = draft;
    setDraft("");
    if (!(await onSend(text))) setDraft(text);
  }
  const suggestions = [
    "Find wireless headphones under 3000",
    "Help me choose a backpack",
    "Compare keyboards under 3000",
  ];
  return (
    <section
      className="panel assistant-panel"
      aria-labelledby="assistant-title"
    >
      <div className="panel-heading assistant-heading">
        <div className="flex items-center gap-3">
          <span className="assistant-heading-icon">
            <Icon name="spark" size={21} />
          </span>
          <div>
            <h2 id="assistant-title">Your shopping assistant</h2>
            <p>Tell me what you have in mind.</p>
          </div>
        </div>
        <span className="ai-label">AI + TOOLS</span>
      </div>
      <div
        className="conversation"
        ref={scroll}
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {messages.length === 0 && (
          <div className="chat-welcome">
            <span className="welcome-symbol">
              <Icon name="spark" size={33} />
            </span>
            <p className="eyebrow">A LITTLE HELP GOES A LONG WAY</p>
            <h2>What are you looking for?</h2>
            <p>
              Find a good fit, compare your options,
              <br className="desktop-break" /> or put a whole bag together.
            </p>
            <div className="suggestions">
              {suggestions.map((suggestion, index) => (
                <button
                  key={suggestion}
                  className="suggestion"
                  disabled={busy}
                  onClick={() => {
                    void onSend(suggestion);
                  }}
                >
                  <Icon
                    name={["headphones", "backpacks", "keyboards"][index]}
                    size={18}
                  />
                  <span>{suggestion}</span>
                </button>
              ))}
            </div>
            <p className="welcome-footnote">
              You’re in control. Orders always need your confirmation.
            </p>
          </div>
        )}
        {messages.map((message) => (
          <MessageBubble
            key={message.id}
            message={message}
            activeConfirmation={confirmationId === message.id}
            busy={busy}
            names={names}
            onSend={(text) => {
              void onSend(text);
            }}
            onAdd={onAdd}
          />
        ))}
        {pending && (
          <div className="typing" role="status">
            <span className="typing-dots" aria-hidden="true">
              •••
            </span>{" "}
            Your assistant is working…
          </div>
        )}
      </div>
      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}
      <form className="chat-composer" onSubmit={submit}>
        <label htmlFor="chat-message" className="sr-only">
          Message your shopping assistant
        </label>
        <div className="composer-field">
          <textarea
            id="chat-message"
            rows={2}
            maxLength={2000}
            value={draft}
            disabled={busy}
            placeholder="Ask for a product, a budget, a better fit…"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button
            className="button button-primary"
            type="submit"
            disabled={busy || !draft.trim()}
          >
            Send
          </button>
        </div>
        <div className="composer-footnote">
          <span>Enter to send · Shift + Enter for a new line</span>
          <span>{draft.length}/2000</span>
        </div>
      </form>
    </section>
  );
}
