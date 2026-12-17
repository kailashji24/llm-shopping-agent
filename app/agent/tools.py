from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.schemas import AddArgs, CompareArgs, EmptyArgs, PlaceOrderArgs, ProductArgs, SearchArgs
from app.services.cart import CartService
from app.services.catalog import get_product, product_dict
from app.services.orders import OrderService

TOOL_SCHEMAS = {
    "search_products": (
        SearchArgs,
        "Search this catalog; optional INR budget and category filters.",
    ),
    "get_product": (ProductArgs, "Get one catalog product with current price and stock."),
    "compare_products": (CompareArgs, "Compare 2 to 4 distinct products and their attributes."),
    "add_to_cart": (AddArgs, "Add a positive quantity to the shopper's cart; stock is checked."),
    "remove_from_cart": (ProductArgs, "Remove a product line from the shopper's cart."),
    "view_cart": (EmptyArgs, "Show the shopper's cart and exact INR totals."),
    "place_order": (PlaceOrderArgs, "Request confirmation or place a confirmed MOCK order."),
}


def tool_definitions() -> list[dict]:
    return [
        {
            "type": "function",
            "function": {
                "name": name,
                "description": description,
                "parameters": schema.model_json_schema(),
            },
        }
        for name, (schema, description) in TOOL_SCHEMAS.items()
    ]


class ToolRunner:
    """The request supplies session_id. Tool arguments cannot override it."""

    def __init__(self, db, session_id, retrieval):
        self.db = db
        self.session_id = session_id
        self.retrieval = retrieval

    def run(self, name: str, args: dict, expected_cart=None) -> dict:
        if name not in TOOL_SCHEMAS:
            return {"error": {"code": "unknown_tool", "message": "Unknown tool"}}
        try:
            validated = TOOL_SCHEMAS[name][0].model_validate(args)
            cart = CartService(self.db, self.session_id)
            match name:
                case "search_products":
                    products = self.retrieval.search(self.db, **validated.model_dump())
                    return {"products": [product_dict(product) for product in products]}
                case "get_product":
                    return product_dict(get_product(self.db, validated.product_id))
                case "compare_products":
                    if len(set(validated.product_ids)) != len(validated.product_ids):
                        raise ValueError("Choose distinct product IDs")
                    return {
                        "products": [
                            product_dict(get_product(self.db, product_id))
                            for product_id in validated.product_ids
                        ]
                    }
                case "add_to_cart":
                    return cart.add(**validated.model_dump()).model_dump(mode="json")
                case "remove_from_cart":
                    return cart.remove(validated.product_id).model_dump(mode="json")
                case "view_cart":
                    return cart.view().model_dump(mode="json")
                case "place_order":
                    return OrderService(self.db, self.session_id).place(
                        validated.confirmed, expected_cart=expected_cart
                    )
        except ValidationError as exc:
            return {"error": {"code": "invalid_arguments", "message": str(exc)}}
        except ValueError as exc:
            return {"error": {"code": "business_rule", "message": str(exc)}}
        except SQLAlchemyError:
            self.db.rollback()
            return {
                "error": {"code": "database_error", "message": "Database operation failed; retry."}
            }
        return {"error": {"code": "unknown_tool", "message": "Unknown tool"}}
