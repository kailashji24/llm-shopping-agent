import { isCart, isChatResponse, isOrder, isProduct, isRecord } from "../types";
import type {
  Cart,
  ChatResponse,
  Order,
  Product,
  ProductFilters,
} from "../types";

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/$/, "");
export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
    public kind = "request",
  ) {
    super(message);
    this.name = "ApiError";
  }
}
interface Options extends RequestInit {
  timeoutMs?: number;
}
export async function request<T>(
  path: string,
  validate: (data: unknown) => data is T,
  options: Options = {},
): Promise<T> {
  const { timeoutMs = 90_000, signal, ...init } = options;
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      let detail = "";
      if (isRecord(data) && typeof data.detail === "string")
        detail = data.detail.slice(0, 200);
      else if (isRecord(data) && Array.isArray(data.detail))
        detail = "Please check the information you entered.";
      const message =
        response.status >= 500
          ? "The server could not complete this request. Please try again."
          : detail ||
            "The request could not be completed. Please check your input.";
      throw new ApiError(message, response.status);
    }
    if (!validate(data))
      throw new ApiError(
        "The server returned an unexpected response. Please refresh and try again.",
      );
    return data;
  } catch (error) {
    if (timedOut)
      throw new ApiError(
        "The request timed out. An action may still have completed; refresh your cart before trying again.",
        undefined,
        "timeout",
      );
    if (signal?.aborted)
      throw new ApiError("Request cancelled.", undefined, "cancelled");
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      "Cannot reach the shopping server. Check your connection and that the backend is running.",
      undefined,
      "network",
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}
export const errorMessage = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
export const isCancelled = (error: unknown) =>
  error instanceof ApiError && error.kind === "cancelled";
export function getProducts(
  filters: Partial<ProductFilters> = {},
  signal?: AbortSignal,
): Promise<Product[]> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value?.trim()) params.set(key, value.trim());
  return request(
    `/products?${params}`,
    (v): v is Product[] => Array.isArray(v) && v.every(isProduct),
    { signal },
  );
}
export const getProduct = (id: number, signal?: AbortSignal) =>
  request<Product>(`/products/${id}`, isProduct, { signal });
export const getCart = (session: string, signal?: AbortSignal) =>
  request<Cart>(`/cart/${encodeURIComponent(session)}`, isCart, { signal });
export const addToCart = (
  session: string,
  productId: number,
  quantity = 1,
  signal?: AbortSignal,
) =>
  request<Cart>(`/cart/${encodeURIComponent(session)}/items`, isCart, {
    method: "POST",
    body: JSON.stringify({ product_id: productId, quantity }),
    signal,
  });
export const removeFromCart = (
  session: string,
  productId: number,
  signal?: AbortSignal,
) =>
  request<Cart>(
    `/cart/${encodeURIComponent(session)}/items/${productId}`,
    isCart,
    { method: "DELETE", signal },
  );
export const sendChat = (
  session: string,
  message: string,
  signal?: AbortSignal,
) =>
  request<ChatResponse>("/chat", isChatResponse, {
    method: "POST",
    body: JSON.stringify({ session_id: session, message }),
    signal,
  });
export const getOrder = (id: number, signal?: AbortSignal) =>
  request<Order>(`/orders/${id}`, isOrder, { signal });
export const getHealth = (signal?: AbortSignal) =>
  request(
    "/health",
    (v): v is { status: string } => isRecord(v) && v.status === "ok",
    { signal, timeoutMs: 5000 },
  );
