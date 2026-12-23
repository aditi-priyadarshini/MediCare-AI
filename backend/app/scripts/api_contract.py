"""The API contract that released apps rely on, and a check that a change does not break it.

An installed Android app keeps calling the API it was built for, so removing a path, removing or
retyping a response field, or adding a required input breaks people who have not updated yet.
Adding paths, optional inputs and response fields is always fine.

    python -m app.scripts.api_contract            # compare the code with tests/api_contract.json
    python -m app.scripts.api_contract --write    # accept the current API as the new contract

Run --write only together with a migration plan in docs/API.md when it removes something.
"""

import json
import sys
from pathlib import Path
from typing import Any

CONTRACT_FILE = Path(__file__).resolve().parents[2] / "tests" / "api_contract.json"
METHODS = ("get", "post", "put", "patch", "delete")


def _resolve(schema: dict, components: dict) -> dict:
    while "$ref" in schema:
        schema = components[schema["$ref"].rsplit("/", 1)[1]]
    return schema


def _type(schema: dict, components: dict) -> str:
    """A short name for a field's type. Order of alternatives does not matter."""
    if "anyOf" in schema:
        return "|".join(sorted({_type(s, components) for s in schema["anyOf"]}))
    schema = _resolve(schema, components)
    if schema.get("type") == "array":
        return f"array<{_type(schema.get('items', {}), components)}>"
    return schema.get("type", "any")


def _fields(
    schema: dict | None, components: dict, prefix: str = "", seen: tuple = ()
) -> dict[str, str]:
    """Every field of a response as a dotted path, following objects and lists."""
    if not schema:
        return {}
    ref = schema.get("$ref")
    if ref in seen:
        return {}
    seen = (*seen, ref) if ref else seen
    out: dict[str, str] = {}
    for option in schema.get("anyOf", []):
        out |= _fields(option, components, prefix, seen)
    schema = _resolve(schema, components)
    if schema.get("type") == "array":
        return out | _fields(schema.get("items"), components, f"{prefix}[]", seen)
    for name, sub in schema.get("properties", {}).items():
        path = f"{prefix}.{name}" if prefix else name
        out[path] = _type(sub, components)
        out |= _fields(sub, components, path, seen)
    return out


def _json_schema(content: dict | None) -> dict | None:
    return next((c.get("schema") for c in (content or {}).values()), None)


def contract(openapi: dict[str, Any]) -> dict[str, Any]:
    components = openapi.get("components", {}).get("schemas", {})
    result = {}
    for path, item in openapi["paths"].items():
        for method in METHODS:
            op = item.get(method)
            if op is None:
                continue
            required = [
                f"{p['in']}:{p['name']}" for p in op.get("parameters", []) if p.get("required")
            ]
            body = _json_schema(op.get("requestBody", {}).get("content"))
            if body:
                required += [f"body:{n}" for n in _resolve(body, components).get("required", [])]
            ok = next((r for c, r in sorted(op["responses"].items()) if c.startswith("2")), {})
            result[f"{method.upper()} {path}"] = {
                "required": sorted(required),
                "response": _fields(_json_schema(ok.get("content")), components),
            }
    return result


def breaking(old: dict[str, Any], new: dict[str, Any]) -> list[str]:
    problems = []
    for op, was in old.items():
        now = new.get(op)
        if now is None:
            problems.append(f"{op}: removed")
            continue
        for name in sorted(set(now["required"]) - set(was["required"])):
            problems.append(f"{op}: {name} is now required")
        for field, kind in was["response"].items():
            if field not in now["response"]:
                problems.append(f"{op}: response field {field} removed")
            elif not set(kind.split("|")) & set(now["response"][field].split("|")):
                problems.append(
                    f"{op}: response field {field} changed from {kind} to {now['response'][field]}"
                )
    return problems


def main() -> int:
    from app.main import create_app

    current = contract(create_app().openapi())
    if "--write" in sys.argv:
        CONTRACT_FILE.write_text(json.dumps(current, indent=1, sort_keys=True) + "\n", "utf-8")
        print(f"Wrote {len(current)} operations to {CONTRACT_FILE}")
        return 0
    problems = breaking(json.loads(CONTRACT_FILE.read_text("utf-8")), current)
    print("\n".join(problems) or f"No breaking changes ({len(current)} operations)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
