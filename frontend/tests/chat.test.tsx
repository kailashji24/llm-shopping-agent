import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useChat } from "../src/hooks/useChat";
import { ChatPanel } from "../src/components/ChatPanel";
import { cart, emptyCart, jsonResponse, product, reply } from "./fixtures";

function Harness() {
  const lock = useRef(false);
  const chat = useChat("test-session", lock, vi.fn(), vi.fn());
  return (
    <ChatPanel
      {...chat}
      busy={chat.pending}
      catalog={[product]}
      onSend={chat.send}
      onAdd={vi.fn()}
    />
  );
}
const confirmation = {
  ...reply,
  reply: "Please confirm this mock order.",
  tool_calls: [
    {
      name: "place_order",
      args: { confirmed: false },
      result_summary: { status: "needs_confirmation", cart },
    },
  ],
};
async function send(text = "headphones") {
  await userEvent.type(
    screen.getByLabelText("Message your shopping assistant"),
    text,
  );
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
}
describe("chat", () => {
  it("sends, disables controls while loading, renders reply and real tool details", async () => {
    let resolve!: (value: Response) => void;
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness />);
    await send();
    expect(screen.getByText("Your assistant is working…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    resolve(jsonResponse(reply));
    expect(await screen.findByText(reply.reply)).toBeInTheDocument();
    await userEvent.click(screen.getByText("Agent steps"));
    expect(screen.getByText("add_to_cart")).toBeInTheDocument();
    expect(screen.getByText(/"product_id": 1/)).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      session_id: "test-session",
      message: "headphones",
    });
  });
  it.each([
    ["Confirm order", "yes, place the order"],
    ["Cancel", "cancel"],
  ])("sends %s only through chat", async (button, message) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(confirmation))
      .mockResolvedValueOnce(
        jsonResponse({ ...reply, reply: "Done.", tool_calls: [] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness />);
    await send("review my order");
    await userEvent.click(await screen.findByRole("button", { name: button }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      session_id: "test-session",
      message,
    });
    expect(fetchMock.mock.calls[1][0]).toContain("/chat");
    await screen.findByText("Done.");
    expect(
      screen.queryByRole("button", { name: "Confirm order" }),
    ).not.toBeInTheDocument();
  });
  it("does not infer a confirmation card from assistant prose", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({
            ...reply,
            reply: "Confirm your order?",
            tool_calls: [],
          }),
        ),
    );
    render(<Harness />);
    await send();
    await screen.findByText("Confirm your order?");
    expect(
      screen.queryByRole("button", { name: "Confirm order" }),
    ).not.toBeInTheDocument();
  });
  it("renders a mock order summary from the confirmed tool result", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({
            ...reply,
            cart: emptyCart,
            tool_calls: [
              {
                name: "place_order",
                args: { confirmed: true },
                result_summary: {
                  id: 7,
                  session_id: "test-session",
                  status: "confirmed",
                  total: "2998.00",
                  created_at: "2026-12-11T00:00:00Z",
                  items: [
                    { product_id: 1, quantity: 2, unit_price: "1499.00" },
                  ],
                },
              },
            ],
          }),
        ),
    );
    render(<Harness />);
    await send();
    expect(
      await screen.findByText("Mock order #7 confirmed"),
    ).toBeInTheDocument();
    expect(screen.getByText("2 × AirBeat Lite")).toBeInTheDocument();
    expect(screen.getByText("₹2,998.00")).toBeInTheDocument();
    expect(
      screen.getByText(/No payment was taken and no items/),
    ).toBeInTheDocument();
  });
  it("renders fallback notice and API product cards", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({
            ...reply,
            reply: "The shopping AI is unavailable. Browse products instead.",
            fallback_products: [product],
          }),
        ),
    );
    render(<Harness />);
    await send();
    expect(
      await screen.findByText("Browse mode is still available"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add AirBeat Lite to cart" }),
    ).toBeInTheDocument();
  });
  it("shows fallback even when there are no product matches", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({
            ...reply,
            reply:
              "The shopping AI is unavailable. You can still browse products and manage your cart.",
            fallback_products: [],
          }),
        ),
    );
    render(<Harness />);
    await send();
    expect(
      await screen.findByText("Browse mode is still available"),
    ).toBeInTheDocument();
  });
  it("shows a readable error and restores the draft on failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    render(<Harness />);
    await send("hello");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot reach the shopping server",
    );
    expect(
      screen.getByLabelText("Message your shopping assistant"),
    ).toHaveValue("hello");
  });
  it("sends on Enter", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(reply)));
    render(<Harness />);
    await userEvent.type(
      screen.getByLabelText("Message your shopping assistant"),
      "hello{Enter}",
    );
    expect(await screen.findByText(reply.reply)).toBeInTheDocument();
  });
});
