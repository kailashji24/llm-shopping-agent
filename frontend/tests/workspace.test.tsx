import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import App from "../src/App";
import { useCart } from "../src/hooks/useCart";
import { cart, emptyCart, jsonResponse, product, reply } from "./fixtures";

function backend() {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === "/health") return jsonResponse({ status: "ok" });
    if (url.pathname === "/products") return jsonResponse([product]);
    if (url.pathname === "/chat") {
      const body = JSON.parse(String(init?.body));
      return jsonResponse({
        ...reply,
        cart: { ...emptyCart, session_id: body.session_id },
        tool_calls: [],
      });
    }
    return jsonResponse({
      ...emptyCart,
      session_id: url.pathname.split("/")[2],
    });
  });
}
it("New session resets the chat and uses a new persisted session", async () => {
  vi.stubGlobal("fetch", backend());
  render(<App />);
  await screen.findByText("AirBeat Lite");
  const oldSession = localStorage.getItem("aisle-shopping-session");
  await userEvent.type(
    screen.getByLabelText("Message your shopping assistant"),
    "hello{Enter}",
  );
  await screen.findByText(reply.reply);
  await userEvent.click(screen.getByRole("button", { name: "New session" }));
  expect(localStorage.getItem("aisle-shopping-session")).not.toBe(oldSession);
  expect(screen.queryByText(reply.reply)).not.toBeInTheDocument();
  expect(screen.getByText("What are you looking for?")).toBeInTheDocument();
});
it("cart edits deactivate an earlier confirmation card", async () => {
  const fetchMock = backend();
  const handler = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input).endsWith("/chat")) {
      const body = JSON.parse(String(init?.body));
      const current = { ...cart, session_id: body.session_id };
      return jsonResponse({
        ...reply,
        cart: current,
        tool_calls: [
          {
            name: "place_order",
            args: { confirmed: false },
            result_summary: { status: "needs_confirmation", cart: current },
          },
        ],
      });
    }
    return handler(input, init);
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<App />);
  await screen.findByText("AirBeat Lite");
  await userEvent.type(
    screen.getByLabelText("Message your shopping assistant"),
    "review{Enter}",
  );
  await screen.findByRole("button", { name: "Confirm order" });
  await userEvent.click(
    screen.getByRole("button", { name: "Add AirBeat Lite to cart" }),
  );
  expect(
    screen.queryByRole("button", { name: "Confirm order" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(/This review is no longer active/),
  ).toBeInTheDocument();
});
it("Review mock order sends a review request, not a direct checkout", async () => {
  const fetchMock = backend();
  const handler = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) =>
    String(input).includes("/cart/")
      ? jsonResponse({
          ...cart,
          session_id: new URL(String(input)).pathname.split("/")[2],
        })
      : handler(input, init),
  );
  vi.stubGlobal("fetch", fetchMock);
  render(<App />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Review mock order" }),
  );
  await screen.findByText(reply.reply);
  const request = fetchMock.mock.calls.find(([url]) =>
    String(url).endsWith("/chat"),
  )!;
  expect(JSON.parse(String(request[1]?.body)).message).toBe(
    "Please review my cart and ask me to confirm a mock order.",
  );
  expect(
    fetchMock.mock.calls.some(
      ([url, init]) =>
        String(url).includes("/orders") && init?.method === "POST",
    ),
  ).toBe(false);
});
it("shows accessible network errors while keeping the workspace usable", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  render(<App />);
  const catalog = screen.getByRole("region", {
    name: "A little of everything",
  });
  expect(await within(catalog).findByRole("alert")).toHaveTextContent(
    "Cannot reach",
  );
  expect(screen.getByRole("button", { name: "Retry catalog" })).toBeEnabled();
  expect(
    screen.getByLabelText("Message your shopping assistant"),
  ).toBeEnabled();
});
it("an old cart read cannot overwrite a newer chat cart", async () => {
  let resolve!: (response: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    ),
  );
  const { result } = renderHook(() =>
    useCart("test-session", { current: false }),
  );
  act(() => result.current.accept(cart));
  await act(async () => resolve(jsonResponse(emptyCart)));
  await waitFor(() => expect(result.current.cart).toEqual(cart));
});
