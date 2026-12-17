// The backend serializes Decimal monetary fields as strings, never JS arithmetic.
export type Money = string;
export interface Product {
  id: number;
  name: string;
  category: string;
  description: string;
  price: Money;
  stock: number;
  tags: string[];
}
export interface CartItem {
  product_id: number;
  name: string;
  quantity: number;
  unit_price: Money;
  line_total: Money;
}
export interface Cart {
  session_id: string;
  items: CartItem[];
  grand_total: Money;
}
export interface OrderItem {
  product_id: number;
  quantity: number;
  unit_price: Money;
}
export interface Order {
  id: number;
  session_id: string;
  status: string;
  total: Money;
  created_at: string;
  items: OrderItem[];
}
export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
  result_summary: Record<string, unknown>;
}
export interface ChatResponse {
  reply: string;
  tool_calls: ToolCall[];
  cart: Cart;
  fallback_products: Product[];
}
export interface ProductFilters {
  query: string;
  category: string;
  max_price: string;
}
export interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  response?: ChatResponse;
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const money = (v: unknown): v is Money =>
  typeof v === "string" && /^\d+(\.\d+)?$/.test(v);
const integer = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;
export function isProduct(v: unknown): v is Product {
  return (
    isRecord(v) &&
    integer(v.id) &&
    typeof v.name === "string" &&
    typeof v.category === "string" &&
    typeof v.description === "string" &&
    money(v.price) &&
    integer(v.stock) &&
    Array.isArray(v.tags) &&
    v.tags.every((t) => typeof t === "string")
  );
}
export function isCart(v: unknown): v is Cart {
  return (
    isRecord(v) &&
    typeof v.session_id === "string" &&
    money(v.grand_total) &&
    Array.isArray(v.items) &&
    v.items.every(
      (i) =>
        isRecord(i) &&
        integer(i.product_id) &&
        typeof i.name === "string" &&
        integer(i.quantity) &&
        money(i.unit_price) &&
        money(i.line_total),
    )
  );
}
export function isOrder(v: unknown): v is Order {
  return (
    isRecord(v) &&
    integer(v.id) &&
    typeof v.session_id === "string" &&
    typeof v.status === "string" &&
    money(v.total) &&
    typeof v.created_at === "string" &&
    Array.isArray(v.items) &&
    v.items.every(
      (i) =>
        isRecord(i) &&
        integer(i.product_id) &&
        integer(i.quantity) &&
        money(i.unit_price),
    )
  );
}
export function isChatResponse(v: unknown): v is ChatResponse {
  return (
    isRecord(v) &&
    typeof v.reply === "string" &&
    isCart(v.cart) &&
    Array.isArray(v.fallback_products) &&
    v.fallback_products.every(isProduct) &&
    Array.isArray(v.tool_calls) &&
    v.tool_calls.every(
      (t) =>
        isRecord(t) &&
        typeof t.name === "string" &&
        isRecord(t.args) &&
        isRecord(t.result_summary),
    )
  );
}
