import { useEffect, useRef, useState } from "react";
import { useSession } from "./hooks/useSession";
import { useProducts } from "./hooks/useProducts";
import { useCart } from "./hooks/useCart";
import { ProductGrid } from "./components/ProductGrid";
import { CartSidebar } from "./components/CartSidebar";
import { Icon } from "./components/Icon";
import { ChatPanel } from "./components/ChatPanel";
import { useChat } from "./hooks/useChat";
import { getHealth } from "./api/client";

function Workspace({
  sessionId,
  onNewSession,
  persistent,
}: {
  sessionId: string;
  onNewSession: () => void;
  persistent: boolean;
}) {
  const lock = useRef(false);
  const products = useProducts();
  const cart = useCart(sessionId, lock);
  const chat = useChat(sessionId, lock, cart.accept, products.refresh);
  const busy = cart.pending || chat.pending;
  const [connection, setConnection] = useState("Checking API");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then(() => setConnection("API connected"))
      .catch(() => {
        if (!controller.signal.aborted) setConnection("API unavailable");
      });
    return () => controller.abort();
  }, []);
  async function add(id: number) {
    chat.invalidateConfirmation();
    const result = await cart.add(id);
    if (result) {
      setNotice("Item added to your bag.");
      products.refresh();
    }
  }
  async function remove(id: number) {
    chat.invalidateConfirmation();
    if (await cart.remove(id)) setNotice("Item removed from your bag.");
  }
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to shopping workspace
      </a>
      <header className="site-header">
        <a className="brand" href="#main">
          <span className="brand-mark">
            <Icon name="bag" size={22} />
          </span>
          Aisle<span className="brand-caption">SHOPPING ASSISTANT</span>
        </a>
        <div className="header-actions">
          <span
            className={`connection ${connection === "API connected" ? "connected" : ""}`}
            role="status"
          >
            {connection}
          </span>
          <button className="button" onClick={onNewSession} disabled={busy}>
            <Icon name="plus" size={16} />
            New session
          </button>
        </div>
      </header>
      <div className="demo-bar">Demo: fictional products, mock payments</div>
      {!persistent && (
        <p role="status" className="storage-notice">
          Browser storage is unavailable. This session lasts until you close or
          reload the page.
        </p>
      )}
      <main id="main">
        <div className="page-intro">
          <p className="eyebrow">LESS SCROLLING. BETTER FINDS.</p>
          <h1>Shopping, with a little help.</h1>
          <p>Explore the catalog, talk it through, and build your bag.</p>
        </div>
        <div className="workspace">
          <ProductGrid
            {...products}
            onSearch={products.search}
            onRetry={products.refresh}
            onAdd={(id) => {
              void add(id);
            }}
            disabled={busy}
          />
          <ChatPanel
            {...chat}
            busy={busy}
            catalog={products.catalog}
            onSend={chat.send}
            onAdd={(id) => {
              void add(id);
            }}
          />
          <CartSidebar
            {...cart}
            busy={busy}
            onRemove={(id) => {
              void remove(id);
            }}
            onRefresh={() => {
              void cart.refresh();
            }}
            onCheckout={() => {
              void chat.send(
                "Please review my cart and ask me to confirm a mock order.",
              );
            }}
          />
        </div>
        <p className="action-notice" role="status">
          {notice}
        </p>
        <footer className="site-footer">
          <span>Thoughtful shopping. Fictional checkout.</span>
          <span>Built with a tool-calling assistant · All prices in INR</span>
        </footer>
      </main>
    </>
  );
}
export default function App() {
  const session = useSession();
  return (
    <Workspace
      key={session.sessionId}
      sessionId={session.sessionId}
      onNewSession={session.newSession}
      persistent={session.persistent}
    />
  );
}
