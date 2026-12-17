import type { Cart, ChatResponse, Product } from "../src/types";
// Test fixtures only. No fixture data is bundled into the application.
export const product: Product = {
  id: 1,
  name: "AirBeat Lite",
  category: "headphones",
  description: "Wireless headphones.",
  price: "1499.00",
  stock: 12,
  tags: ["wireless"],
};
export const emptyCart: Cart = {
  session_id: "test-session",
  items: [],
  grand_total: "0.00",
};
export const cart: Cart = {
  session_id: "test-session",
  items: [
    {
      product_id: 1,
      name: product.name,
      quantity: 2,
      unit_price: "1499.00",
      line_total: "2998.00",
    },
  ],
  grand_total: "2998.00",
};
export const reply: ChatResponse = {
  reply: "Here are your headphones.",
  cart,
  tool_calls: [
    {
      name: "add_to_cart",
      args: { product_id: 1 },
      result_summary: { ...cart },
    },
  ],
  fallback_products: [],
};
export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
