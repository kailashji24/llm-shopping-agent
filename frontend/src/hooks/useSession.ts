import { useState } from "react";

const KEY = "aisle-shopping-session";
function createSession() {
  const id = crypto.randomUUID();
  try {
    localStorage.setItem(KEY, id);
    return { id, persistent: true };
  } catch {
    return { id, persistent: false };
  }
}
function loadSession() {
  try {
    const id = localStorage.getItem(KEY);
    if (
      id &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    )
      return { id, persistent: true };
  } catch {
    /* Browsers can deny storage. Continue with an in-memory session. */
  }
  return createSession();
}
export function useSession() {
  const [session, setSession] = useState(loadSession);
  function newSession() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* Storage is optional. */
    }
    setSession(createSession());
  }
  return { sessionId: session.id, persistent: session.persistent, newSession };
}
