import type { Money } from "./types";
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
export const formatMoney = (amount: Money) => inr.format(Number(amount));
