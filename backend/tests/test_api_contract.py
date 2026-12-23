"""Installed apps keep calling the API they were built for, so the contract may only grow."""

import copy
import json

from app.scripts.api_contract import CONTRACT_FILE, breaking, contract


def test_api_has_no_breaking_change(app):
    problems = breaking(json.loads(CONTRACT_FILE.read_text("utf-8")), contract(app.openapi()))
    assert problems == [], "See app/scripts/api_contract.py before accepting a breaking change"


def test_the_check_notices_what_would_break_an_old_app():
    old = {"GET /a": {"required": [], "response": {"id": "string", "n": "integer|null"}}}
    assert breaking(old, copy.deepcopy(old)) == []
    grown = {"GET /a": {"required": [], "response": {"id": "string", "n": "integer", "x": "any"}}}
    assert breaking(old, grown | {"GET /b": {"required": ["query:q"], "response": {}}}) == []
    changed = {"GET /a": {"required": ["query:q"], "response": {"id": "integer"}}}
    assert breaking(old, changed) == [
        "GET /a: query:q is now required",
        "GET /a: response field id changed from string to integer",
        "GET /a: response field n removed",
    ]
    assert breaking(old, {}) == ["GET /a: removed"]
