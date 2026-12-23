"""Purchase history: every pack, newest first, with a total that says what it leaves out."""

import pytest


def med(actor, name="Metformin"):
    return actor.post(
        "/medications", json={"display_name": name, "strength_text": "500 mg"}
    ).json()["id"]


def pack(actor, mid, **over):
    resp = actor.post(f"/medications/{mid}/supplies", json={"quantity_initial": 30, **over})
    assert resp.status_code == 201, resp.text
    return resp.json()


def purchases(actor, query=""):
    resp = actor.get(f"/medications/purchases{query}")
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_every_pack_is_listed_newest_first(alice, bob):
    a, b = med(alice), med(alice, "Aspirin")
    pack(alice, a, received_on="2026-10-01", seller="  City Pharmacy ", price_paid_inr=120.5)
    pack(alice, b)
    gone = pack(alice, b, received_on="2026-11-02", price_paid_inr=40)
    pack(bob, med(bob), received_on="2026-12-01", price_paid_inr=999)
    alice.patch(f"/supplies/{gone['id']}", json={"status": "discarded", "quantity_remaining": 0})
    body = purchases(alice)
    assert [(p["medication_name"], p["bought_on"], p["price_paid_inr"]) for p in body["items"]] == [
        ("Aspirin", "2026-11-02", 40),
        ("Metformin", "2026-10-01", 120.5),
        ("Aspirin", None, None),
    ]
    assert body["items"][1]["seller"] == "City Pharmacy"
    assert (body["total"], body["sum_paid_inr"], body["without_price"]) == (3, 160.5, 1)
    page = purchases(alice, "?limit=1&offset=1")
    assert [p["medication_name"] for p in page["items"]] == ["Metformin"]
    assert page["sum_paid_inr"] == 160.5  # over all, not over this page


def test_mistakes_disappear_and_details_can_be_corrected(alice):
    mid = med(alice)
    wrong, right = pack(alice, mid, price_paid_inr=1), pack(alice, mid, price_paid_inr=2)
    alice.patch(f"/supplies/{wrong['id']}", json={"status": "entered_in_error"})
    fixed = alice.patch(f"/supplies/{right['id']}", json={"price_paid_inr": 200, "seller": "A"})
    assert fixed.status_code == 200 and fixed.json()["price_paid_inr"] == 200
    assert (purchases(alice)["total"], purchases(alice)["sum_paid_inr"]) == (1, 200)


@pytest.mark.parametrize(
    "bad", [{"price_paid_inr": -1}, {"seller": "x" * 201}, {"received_on": "2999-01-01"}]
)
def test_bad_values(alice, bad):
    resp = alice.post(f"/medications/{med(alice)}/supplies", json={"quantity_initial": 1, **bad})
    assert resp.status_code == 422
