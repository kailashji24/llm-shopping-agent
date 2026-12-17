import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProductCard } from "../src/components/ProductCard";
import { ProductGrid } from "../src/components/ProductGrid";
import { CartSidebar } from "../src/components/CartSidebar";
import { cart, emptyCart, product } from "./fixtures";

describe("catalog and cart", () => {
  it.each([
    [12, "In stock"],
    [1, "Low stock · 1 left"],
    [0, "Out of stock"],
  ])("shows stock %s", (stock, label) => {
    render(
      <ProductCard
        product={{ ...product, stock: Number(stock) }}
        onAdd={vi.fn()}
      />,
    );
    expect(screen.getByText(label)).toBeInTheDocument();
    if (stock === 0) expect(screen.getByRole("button")).toBeDisabled();
  });
  it("adds a product by its real id", async () => {
    const add = vi.fn();
    render(<ProductCard product={product} onAdd={add} />);
    await userEvent.click(screen.getByRole("button", { name: /Add AirBeat/ }));
    expect(add).toHaveBeenCalledWith(1);
    expect(screen.getByText("₹1,499.00")).toBeInTheDocument();
  });
  it("submits product search and filters", async () => {
    const search = vi.fn();
    render(
      <ProductGrid
        products={[product]}
        categories={["headphones"]}
        loading={false}
        error=""
        disabled={false}
        onSearch={search}
        onAdd={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Search products"), "wireless");
    await userEvent.selectOptions(
      screen.getByLabelText("Category"),
      "headphones",
    );
    await userEvent.type(screen.getByLabelText("Max price (₹)"), "3000");
    await userEvent.click(
      screen.getByRole("button", { name: "Search catalog" }),
    );
    expect(search).toHaveBeenCalledWith({
      query: "wireless",
      category: "headphones",
      max_price: "3000",
    });
  });
  it("shows cart quantities, totals and removal", async () => {
    const remove = vi.fn();
    render(
      <CartSidebar
        cart={cart}
        loading={false}
        busy={false}
        error=""
        onRemove={remove}
        onRefresh={vi.fn()}
      />,
    );
    const list = screen.getByRole("list");
    expect(within(list).getByText("AirBeat Lite")).toBeInTheDocument();
    expect(within(list).getByText("2 × ₹1,499.00")).toBeInTheDocument();
    expect(screen.getAllByText("₹2,998.00")).toHaveLength(2);
    await userEvent.click(
      screen.getByRole("button", { name: "Remove AirBeat Lite" }),
    );
    expect(remove).toHaveBeenCalledWith(1);
  });
  it("shows an empty cart", () => {
    render(
      <CartSidebar
        cart={emptyCart}
        loading={false}
        busy={false}
        error=""
        onRemove={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByText("Room for a good find")).toBeInTheDocument();
  });
  it("shows a readable cart error and refresh action", async () => {
    const refresh = vi.fn();
    render(
      <CartSidebar
        cart={null}
        loading={false}
        busy={false}
        error="Server unavailable"
        onRemove={vi.fn()}
        onRefresh={refresh}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Server unavailable");
    await userEvent.click(screen.getByRole("button", { name: "Refresh cart" }));
    expect(refresh).toHaveBeenCalled();
  });
});
