import json
import logging
import re
from collections import OrderedDict, deque
from dataclasses import dataclass, field
from threading import RLock

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage

from app.agent.prompts import SYSTEM_PROMPT
from app.agent.tools import ToolRunner, tool_definitions
from app.schemas import ChatOut, ProductOut, ToolCallOut
from app.services.cart import CartService, cart_fingerprint
from app.services.catalog import search_products
from app.services.retrieval import RetrievalService

logger = logging.getLogger(__name__)
MAX_STEPS = 5
MAX_CALLS_PER_ROUND = 8


def is_confirmation(message: str) -> bool:
    normalized = re.sub(r"[.!?,]", "", message.lower()).strip()
    normalized = " ".join(normalized.split())
    return normalized in {
        "yes",
        "confirm",
        "confirmed",
        "yes place the order",
        "place the order",
        "confirm order",
        "confirm the order",
        "yes confirm",
        "yes please",
    }


@dataclass
class Conversation:
    history: deque = field(default_factory=lambda: deque(maxlen=10))
    pending_cart: tuple | None = None


class ShoppingAgent:
    def __init__(self, settings, llm=None, retrieval=None):
        self.settings = settings
        self.llm = llm
        self.retrieval = retrieval or RetrievalService(settings)
        self.conversations = OrderedDict()
        # Single-process demo: serialize chat turns, including overlapping turns in a session.
        self.lock = RLock()

    def _model(self):
        if self.llm is None:
            if not self.settings.groq_api_key.get_secret_value():
                raise RuntimeError("GROQ_API_KEY is not configured")
            from langchain_groq import ChatGroq

            self.llm = ChatGroq(
                model=self.settings.groq_model,
                api_key=self.settings.groq_api_key,
                temperature=0,
                timeout=15,
                max_retries=0,
            )
        return self.llm

    def chat(self, db, session_id: str, message: str) -> ChatOut:
        with self.lock:
            state = self.conversations.setdefault(session_id, Conversation())
            self.conversations.move_to_end(session_id)
            if len(self.conversations) > 1000:
                self.conversations.popitem(last=False)
            authorized_cart = state.pending_cart if is_confirmation(message) else None
            state.pending_cart = None  # Approval is valid only for the immediately next turn.
            cart = CartService(db, session_id)
            runner = ToolRunner(db, session_id, self.retrieval)
            traces = []

            def finish(reply, fallback_products=None):
                state.history.extend([HumanMessage(content=message), AIMessage(content=reply)])
                return ChatOut(
                    reply=reply,
                    tool_calls=traces,
                    cart=cart.view(),
                    fallback_products=fallback_products or [],
                )

            messages = [
                SystemMessage(content=SYSTEM_PROMPT),
                *state.history,
                HumanMessage(content=message),
            ]
            try:
                model = self._model().bind_tools(tool_definitions())
                for _ in range(MAX_STEPS):
                    response = model.invoke(messages)
                    calls = list(response.tool_calls) + list(response.invalid_tool_calls)
                    if not calls:
                        reply = (
                            response.content
                            if isinstance(response.content, str)
                            else "Please try again."
                        )
                        return finish(
                            reply or "Please tell me what you want to find in the catalog."
                        )
                    if len(calls) > MAX_CALLS_PER_ROUND:
                        return finish(
                            "Too many tool requests in one turn. Please ask for fewer actions."
                        )
                    messages.append(response)
                    for call in calls:
                        name = call.get("name") or "unknown"
                        raw_args = call.get("args", {})
                        args = dict(raw_args) if isinstance(raw_args, dict) else raw_args
                        if name in {"add_to_cart", "remove_from_cart"}:
                            authorized_cart = None
                        if name == "place_order" and isinstance(args, dict):
                            if args.get("confirmed") is True and authorized_cart is None:
                                args["confirmed"] = False
                        result = runner.run(name, args, expected_cart=authorized_cart)
                        traces.append(
                            ToolCallOut(
                                name=name,
                                args=args
                                if isinstance(args, dict)
                                else {"invalid_arguments": str(args)},
                                result_summary=result,
                            )
                        )
                        messages.append(
                            ToolMessage(
                                content=json.dumps(result), tool_call_id=call.get("id") or "invalid"
                            )
                        )
                        if name == "place_order" and result.get("status") == "needs_confirmation":
                            summary = cart.view()
                            state.pending_cart = cart_fingerprint(summary)
                            lines = "; ".join(
                                f"{item.quantity} x {item.name} (INR {item.line_total:.2f})"
                                for item in summary.items
                            )
                            return finish(
                                f"Mock order: {lines}. Total INR {summary.grand_total:.2f}. "
                                "Confirm this order? Reply 'yes, place the order' or 'confirm'."
                            )
                        if name == "place_order" and result.get("status") == "confirmed":
                            return finish(
                                f"Mock order #{result['id']} confirmed. "
                                f"Total INR {result['total']}. "
                                "No payment was taken."
                            )
                return finish(
                    "I reached the tool-step limit. Your current cart is shown; please continue."
                )
            except Exception as exc:
                # Do not log user text, prompts, credentials, or provider error bodies.
                logger.warning("Shopping LLM unavailable (%s)", type(exc).__name__)
                db.rollback()
                products = search_products(db, message, limit=5)
                reply = (
                    "The shopping AI is unavailable. "
                    "You can still browse products and manage your cart."
                )
                if products:
                    reply += (
                        " Keyword matches: "
                        + "; ".join(
                            f"{product.name} (INR {product.price:.2f})" for product in products
                        )
                        + "."
                    )
                if traces:
                    reply += (
                        " Some tools ran before the interruption; "
                        "check the tool results and current cart."
                    )
                return finish(reply, [ProductOut.model_validate(p) for p in products])
