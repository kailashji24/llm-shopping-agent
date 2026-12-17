import { isCart, isOrder } from "./types";
import type { ChatResponse } from "./types";

export function confirmationCart(response: ChatResponse) {
  const result = [...response.tool_calls]
    .reverse()
    .find(
      (t) =>
        t.name === "place_order" &&
        t.result_summary.status === "needs_confirmation",
    )?.result_summary;
  return result && isCart(result.cart) ? result.cart : null;
}
export function confirmedOrder(response: ChatResponse) {
  const result = [...response.tool_calls]
    .reverse()
    .find(
      (t) =>
        t.name === "place_order" && t.result_summary.status === "confirmed",
    )?.result_summary;
  return isOrder(result) ? result : null;
}
// There is no backend mode flag. Keep this explicit contract in one place.
export const isFallback = (response: ChatResponse) =>
  response.reply.startsWith("The shopping AI is unavailable.") ||
  response.fallback_products.length > 0;
