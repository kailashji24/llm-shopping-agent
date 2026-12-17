import { describe, expect, it, vi } from "vitest";
import {
  getProducts,
  addToCart,
  getCart,
  request,
  sendChat,
} from "../src/api/client";
import { cart, jsonResponse, product, reply } from "./fixtures";

describe("API client", () => {
  it("loads validated products and encodes filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([product]));
    vi.stubGlobal("fetch", fetchMock);
    expect(
      await getProducts({ query: "wireless & quiet", max_price: "3000" }),
    ).toEqual([product]);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "query=wireless+%26+quiet&max_price=3000",
    );
  });
  it("sends the backend cart argument shape", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(cart));
    vi.stubGlobal("fetch", fetchMock);
    await addToCart("test-session", 1, 2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      product_id: 1,
      quantity: 2,
    });
  });
  it("sends only session and message to chat", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(reply));
    vi.stubGlobal("fetch", fetchMock);
    await sendChat("test-session", "confirm");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      session_id: "test-session",
      message: "confirm",
    });
  });
  it("explains a 4xx business error", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(jsonResponse({ detail: "Insufficient stock" }, 400)),
    );
    await expect(addToCart("a", 1)).rejects.toThrow("Insufficient stock");
  });
  it("explains a network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );
    await expect(getProducts()).rejects.toThrow(
      "Cannot reach the shopping server",
    );
  });
  it("does not expose a raw 500 response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("stack trace", { status: 500 })),
    );
    await expect(getProducts()).rejects.toThrow(
      "The server could not complete",
    );
  });
  it("rejects malformed successful responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ items: null })),
    );
    await expect(getCart("a")).rejects.toThrow("unexpected response");
  });
  it("times out without automatically retrying a mutation", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const pending = request(
      "/chat",
      (v): v is object => typeof v === "object",
      { timeoutMs: 10 },
    );
    const assertion = expect(pending).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(11);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
