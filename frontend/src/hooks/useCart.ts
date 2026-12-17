import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  addToCart,
  errorMessage,
  getCart,
  isCancelled,
  removeFromCart,
} from "../api/client";
import type { Cart } from "../types";

export function useCart(sessionId: string, actionLock: RefObject<boolean>) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const controllers = useRef(new Set<AbortController>());
  const accept = useCallback((next: Cart) => {
    sequence.current += 1;
    setCart(next);
    setLoading(false);
    setError("");
  }, []);
  const refresh = useCallback(async () => {
    const version = ++sequence.current;
    const controller = new AbortController();
    controllers.current.add(controller);
    setLoading(true);
    try {
      const result = await getCart(sessionId, controller.signal);
      if (!controller.signal.aborted && sequence.current === version)
        accept(result);
    } catch (e) {
      if (
        !controller.signal.aborted &&
        sequence.current === version &&
        !isCancelled(e)
      )
        setError(errorMessage(e));
    } finally {
      controllers.current.delete(controller);
      if (!controller.signal.aborted && sequence.current === version)
        setLoading(false);
    }
  }, [sessionId, accept]);
  useEffect(() => {
    void refresh();
    const current = controllers.current;
    return () => {
      current.forEach((controller) => controller.abort());
    };
  }, [refresh]);
  async function mutate(action: (signal: AbortSignal) => Promise<Cart>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setPending(true);
    setLoading(false);
    setError("");
    ++sequence.current;
    const controller = new AbortController();
    controllers.current.add(controller);
    try {
      const result = await action(controller.signal);
      if (!controller.signal.aborted) {
        accept(result);
        return result;
      }
    } catch (e) {
      if (!isCancelled(e)) setError(errorMessage(e));
    } finally {
      actionLock.current = false;
      setPending(false);
      controllers.current.delete(controller);
    }
  }
  return {
    cart,
    loading,
    pending,
    error,
    accept,
    refresh,
    add: (id: number) =>
      mutate((signal) => addToCart(sessionId, id, 1, signal)),
    remove: (id: number) =>
      mutate((signal) => removeFromCart(sessionId, id, signal)),
  };
}
