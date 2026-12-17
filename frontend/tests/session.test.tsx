import { expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSession } from "../src/hooks/useSession";

it("persists the session across reload-like remounts and resets it", () => {
  const first = renderHook(useSession);
  const id = first.result.current.sessionId;
  first.unmount();
  const second = renderHook(useSession);
  expect(second.result.current.sessionId).toBe(id);
  act(() => second.result.current.newSession());
  expect(second.result.current.sessionId).not.toBe(id);
  expect(localStorage.getItem("aisle-shopping-session")).toBe(
    second.result.current.sessionId,
  );
});
it("continues safely when storage is denied", () => {
  vi.spyOn(localStorage, "getItem").mockImplementation(() => {
    throw new Error("denied");
  });
  vi.spyOn(localStorage, "setItem").mockImplementation(() => {
    throw new Error("denied");
  });
  const { result } = renderHook(useSession);
  expect(result.current.sessionId).toMatch(/^[\da-f-]{36}$/);
  expect(result.current.persistent).toBe(false);
});
