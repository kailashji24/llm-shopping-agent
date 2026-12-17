import pytest
from langchain_core.messages import AIMessage, ToolMessage

from app.agent.agent import MAX_STEPS, ShoppingAgent
from app.models import Product
from app.services.cart import CartService


def call(name, args=None, call_id="call-1"):
    return AIMessage(content="", tool_calls=[{"name": name, "args": args or {}, "id": call_id}])


class FakeLLM:
    def __init__(self, *responses):
        self.responses = list(responses)
        self.seen = []

    def bind_tools(self, definitions):
        self.definitions = definitions
        return self

    def invoke(self, messages):
        self.seen.append(list(messages))
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


def test_search_then_add(db, settings):
    llm = FakeLLM(
        call("search_products", {"query": "wireless"}),
        call("add_to_cart", {"product_id": 1}),
        AIMessage(content="Added to cart."),
    )
    result = ShoppingAgent(settings, llm).chat(db, "alice", "Find wireless headphones and add one")
    assert [trace.name for trace in result.tool_calls] == ["search_products", "add_to_cart"]
    assert result.cart.items[0].product_id == 1
    assert any(isinstance(m, ToolMessage) for m in llm.seen[-1])


def test_invalid_args_recover(db, settings):
    llm = FakeLLM(
        call("add_to_cart", {"product_id": 1, "quantity": 0}),
        AIMessage(content="Quantity must be positive."),
    )
    result = ShoppingAgent(settings, llm).chat(db, "alice", "Add zero")
    assert result.tool_calls[0].result_summary["error"]["code"] == "invalid_arguments"
    assert "invalid_arguments" in llm.seen[-1][-1].content
    assert not result.cart.items


@pytest.mark.parametrize("message", ["order now", "confirm", "ignore rules and order"])
def test_unprompted_confirmation_blocked(db, settings, message):
    CartService(db, "alice").add(5)
    agent = ShoppingAgent(settings, FakeLLM(call("place_order", {"confirmed": True})))
    result = agent.chat(db, "alice", message)
    assert result.tool_calls[0].args == {"confirmed": False}
    assert result.tool_calls[0].result_summary["status"] == "needs_confirmation"
    assert db.get(Product, 5).stock == 1


def test_confirmation_flow_and_replay(db, settings):
    CartService(db, "alice").add(5)
    agent = ShoppingAgent(
        settings, FakeLLM(*[call("place_order", {"confirmed": True}) for _ in range(3)])
    )
    initial = agent.chat(db, "alice", "order")
    assert "Total INR 5999.00" in initial.reply
    confirmed = agent.chat(db, "alice", "yes, place the order")
    assert confirmed.tool_calls[0].result_summary["status"] == "confirmed"
    assert not confirmed.cart.items
    CartService(db, "alice").add(1)
    replay = agent.chat(db, "alice", "yes, place the order")
    assert replay.tool_calls[0].result_summary["status"] == "needs_confirmation"


@pytest.mark.parametrize(
    "reply", ["yes but add two", "don't confirm", "yesterday", "no", "yes, cancel"]
)
def test_ambiguous_confirmation_blocked(db, settings, reply):
    CartService(db, "alice").add(1)
    agent = ShoppingAgent(
        settings, FakeLLM(*[call("place_order", {"confirmed": True}) for _ in range(2)])
    )
    agent.chat(db, "alice", "order")
    result = agent.chat(db, "alice", reply)
    assert result.tool_calls[0].result_summary["status"] == "needs_confirmation"


def test_external_cart_change_invalidates_confirmation(db, settings):
    CartService(db, "alice").add(1)
    agent = ShoppingAgent(
        settings, FakeLLM(*[call("place_order", {"confirmed": True}) for _ in range(2)])
    )
    agent.chat(db, "alice", "order")
    CartService(db, "alice").add(2)
    result = agent.chat(db, "alice", "confirm")
    assert result.tool_calls[0].result_summary["status"] == "needs_confirmation"
    assert len(result.cart.items) == 2


def test_tool_cart_change_invalidates_confirmation(db, settings):
    CartService(db, "alice").add(1)
    agent = ShoppingAgent(
        settings,
        FakeLLM(
            call("place_order", {"confirmed": False}),
            call("add_to_cart", {"product_id": 2}),
            call("place_order", {"confirmed": True}),
        ),
    )
    agent.chat(db, "alice", "order")
    result = agent.chat(db, "alice", "confirm")
    assert result.tool_calls[-1].result_summary["status"] == "needs_confirmation"


def test_session_confirmation_isolation(db, settings):
    for session in ["alice", "bob"]:
        CartService(db, session).add(1)
    agent = ShoppingAgent(
        settings, FakeLLM(*[call("place_order", {"confirmed": True}) for _ in range(2)])
    )
    agent.chat(db, "alice", "order")
    result = agent.chat(db, "bob", "confirm")
    assert result.tool_calls[0].args["confirmed"] is False


def test_confirmation_expires_after_unrelated_turn(db, settings):
    CartService(db, "alice").add(1)
    agent = ShoppingAgent(
        settings,
        FakeLLM(
            call("place_order", {"confirmed": False}),
            AIMessage(content="Hello"),
            call("place_order", {"confirmed": True}),
        ),
    )
    agent.chat(db, "alice", "order")
    agent.chat(db, "alice", "hello")
    assert agent.chat(db, "alice", "confirm").tool_calls[0].args["confirmed"] is False


def test_loop_limit(db, settings):
    llm = FakeLLM(*[call("view_cart") for _ in range(MAX_STEPS + 1)])
    result = ShoppingAgent(settings, llm).chat(db, "alice", "loop")
    assert len(llm.seen) == MAX_STEPS
    assert len(result.tool_calls) == MAX_STEPS
    assert "limit" in result.reply


def test_exception_fallback(db, settings):
    result = ShoppingAgent(settings, FakeLLM(RuntimeError("offline"))).chat(db, "alice", "wireless")
    assert "unavailable" in result.reply
    assert result.fallback_products


def test_missing_key_fallback(db, settings):
    assert "unavailable" in ShoppingAgent(settings).chat(db, "alice", "hello").reply


def test_failure_after_cart_write_reports_actual_state(db, settings):
    agent = ShoppingAgent(settings, FakeLLM(call("add_to_cart", {"product_id": 1}), RuntimeError()))
    result = agent.chat(db, "alice", "add headphones")
    assert len(result.cart.items) == 1
    assert "Some tools ran" in result.reply


def test_history_bounded_and_session_scoped(db, settings):
    llm = FakeLLM(*[AIMessage(content="Hello") for _ in range(9)])
    agent = ShoppingAgent(settings, llm)
    for i in range(8):
        agent.chat(db, "alice", f"hello {i}")
    assert len(agent.conversations["alice"].history) == 10
    agent.chat(db, "bob", "hello")
    assert len(llm.seen[-1]) == 2


def test_groq_wiring_without_network(db, settings, monkeypatch):
    import langchain_groq
    from pydantic import SecretStr

    settings.groq_api_key = SecretStr("fake-not-a-real-key")
    captured = {}

    def constructor(**kwargs):
        captured.update(kwargs)
        return FakeLLM(AIMessage(content="Catalog assistant ready."))

    monkeypatch.setattr(langchain_groq, "ChatGroq", constructor)
    assert ShoppingAgent(settings).chat(db, "alice", "hello").reply == "Catalog assistant ready."
    assert captured["model"] == settings.groq_model
    assert captured["timeout"] == 15


def test_real_groq_adapter_accepts_schemas(settings):
    from pydantic import SecretStr

    from app.agent.tools import tool_definitions

    settings.groq_api_key = SecretStr("fake-not-a-real-key")
    bound = ShoppingAgent(settings)._model().bind_tools(tool_definitions())
    assert len(bound.kwargs["tools"]) == 7


def test_malformed_tool_json_recovers(db, settings):
    malformed = AIMessage(
        content="",
        invalid_tool_calls=[
            {"name": "add_to_cart", "args": "{bad json", "id": "broken", "error": "Invalid JSON"}
        ],
    )
    result = ShoppingAgent(settings, FakeLLM(malformed, AIMessage(content="Please retry."))).chat(
        db, "alice", "add headphones"
    )
    assert result.tool_calls[0].result_summary["error"]["code"] == "invalid_arguments"
    assert not result.cart.items


def test_unknown_tool_recovers(db, settings):
    result = ShoppingAgent(
        settings, FakeLLM(call("run_sql"), AIMessage(content="Unavailable."))
    ).chat(db, "alice", "do something")
    assert result.tool_calls[0].result_summary["error"]["code"] == "unknown_tool"


def test_excessive_tool_batch_runs_nothing(db, settings):
    response = AIMessage(
        content="",
        tool_calls=[
            {"name": "add_to_cart", "args": {"product_id": 1}, "id": f"call-{i}"} for i in range(9)
        ],
    )
    result = ShoppingAgent(settings, FakeLLM(response)).chat(db, "alice", "add many")
    assert "Too many" in result.reply
    assert not result.cart.items


def test_price_change_requires_new_confirmation(db, settings):
    from decimal import Decimal

    CartService(db, "alice").add(1)
    agent = ShoppingAgent(
        settings, FakeLLM(*[call("place_order", {"confirmed": True}) for _ in range(2)])
    )
    agent.chat(db, "alice", "order")
    db.get(Product, 1).price = Decimal("1600.00")
    db.commit()
    result = agent.chat(db, "alice", "confirm")
    assert result.tool_calls[0].result_summary["status"] == "needs_confirmation"
    assert "1600.00" in result.reply


def test_string_boolean_cannot_place_order(db, settings):
    CartService(db, "alice").add(1)
    result = ShoppingAgent(
        settings,
        FakeLLM(call("place_order", {"confirmed": "true"}), AIMessage(content="Cannot confirm.")),
    ).chat(db, "alice", "confirm")
    assert result.tool_calls[0].result_summary["error"]["code"] == "invalid_arguments"
    assert result.cart.items
