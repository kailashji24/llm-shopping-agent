import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { errorMessage, isCancelled, sendChat } from "../api/client";
import { confirmationCart } from "../response";
import type { Cart, Message } from "../types";

export function useChat(
  sessionId: string,
  actionLock: RefObject<boolean>,
  acceptCart: (cart: Cart) => void,
  refreshProducts: () => void,
) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [confirmationId, setConfirmationId] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function send(message: string) {
    const text = message.trim();
    if (!text || text.length > 2000 || actionLock.current) return false;
    actionLock.current = true;
    setPending(true);
    setError("");
    setConfirmationId(null);
    const controller = new AbortController();
    request.current = controller;
    setMessages((previous) => [
      ...previous,
      { id: crypto.randomUUID(), role: "user", text },
    ]);
    try {
      const response = await sendChat(sessionId, text, controller.signal);
      if (controller.signal.aborted) return false;
      const id = crypto.randomUUID();
      setMessages((previous) => [
        ...previous,
        { id, role: "assistant", text: response.reply, response },
      ]);
      acceptCart(response.cart);
      refreshProducts();
      if (confirmationCart(response)) setConfirmationId(id);
      return true;
    } catch (e) {
      if (!isCancelled(e)) setError(errorMessage(e));
      return false;
    } finally {
      actionLock.current = false;
      if (!controller.signal.aborted) setPending(false);
    }
  }
  return {
    messages,
    pending,
    error,
    confirmationId,
    send,
    invalidateConfirmation: () => setConfirmationId(null),
  };
}
