"""Real places from OpenStreetMap in the care directory."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.discovery import places
from app.discovery.models import Doctor, Pharmacy, ProviderSource

NOW = datetime(2026, 12, 24, 10, tzinfo=UTC)


def node(i, tags, lat=20.27, lon=85.84):
    return {"type": "node", "id": i, "lat": lat, "lon": lon, "tags": tags}


ELEMENTS = [
    node(1, {"place": "city", "name": "ଭୁବନେଶ୍ୱର", "name:en": "Bhubaneswar"}),
    node(2, {"amenity": "pharmacy", "name": "Asha  Medicals", "opening_hours": "24/7",
             "phone": "+91 1234567890;+91 99", "addr:street": "Main Road"}, 20.28),
    {"type": "way", "id": 3, "center": {"lat": 20.3, "lon": 85.8},
     "tags": {"amenity": "hospital", "name": "City Hospital", "addr:city": "Cuttack"}},
    node(4, {"amenity": "doctors", "name": "Dr Rao Clinic"}),
    node(5, {"amenity": "pharmacy"}),  # no name
    node(6, {"amenity": "pharmacy", "name": "Far away"}, 25.0, 80.0),  # no town near: left out
]  # fmt: skip


def load(db, elements=ELEMENTS, now=NOW):
    out = places.store(db, places.rows(elements, "Odisha"), "Odisha", now)
    db.commit()
    return out


def test_map_entries_become_directory_rows_and_say_what_is_missing():
    shop, hospital, clinic = places.rows(ELEMENTS, "Odisha")
    assert shop["name"] == "Asha Medicals" and shop["city"] == "Bhubaneswar"
    assert shop["phone"] == "+91 1234567890" and shop["address_line"] == "Main Road"
    assert (hospital["kind"], hospital["city"]) == ("hospital", "Cuttack")
    assert hospital["external_ref"] == "osm:way/3"
    assert clinic["kind"] == "clinic" and "No street address" in clinic["address_line"]
    assert clinic["phone"] is None


def test_pharmacies_and_hospitals_are_searched_apart_with_their_source(alice, db):
    demo = ProviderSource(
        name="Demo",
        kind="directory",
        licence=places.DEMO_LICENCE,
        jurisdiction="IN",
        retrieved_on=NOW.date(),
        stale_after_hours=1,
    )
    db.add(demo)
    db.flush()
    common = {"city": "Bhubaneswar", "source_id": demo.id, "source_observed_at": NOW}
    db.add(Pharmacy(name="Made up", address_line="Demo", **common))
    db.add(Doctor(display_name="Dr Made Up", **common))
    db.commit()
    assert alice.get("/doctors/search").json()["total"] == 1
    assert load(db) == (3, 0)
    assert places.retire_demo(db) == 2
    db.commit()
    found = alice.get("/pharmacies/search").json()
    assert [p["name"] for p in found["items"]] == ["Asha Medicals"]
    assert found["items"][0]["source"]["name"] == "OpenStreetMap"
    near = alice.get("/pharmacies/search?kind=hospital&lat=20.27&lon=85.84").json()["items"]
    assert [(p["name"], p["kind"]) for p in near] == [
        ("Dr Rao Clinic", "clinic"),
        ("City Hospital", "hospital"),
    ]
    assert alice.get("/pharmacies/search?kind=spa").status_code == 422
    assert alice.get("/doctors/search").json()["total"] == 0  # the made-up doctors are gone


def test_a_second_import_updates_and_retires_but_never_on_an_empty_answer(db):
    load(db)
    later = NOW + timedelta(days=30)
    changed = [ELEMENTS[0], node(2, {"amenity": "pharmacy", "name": "Asha Pharmacy"})]
    assert load(db, changed, later) == (1, 2)
    rows = db.scalars(select(Pharmacy).where(Pharmacy.external_ref.is_not(None))).all()
    assert {(p.name, p.status) for p in rows if p.external_ref == "osm:node/2"} == {
        ("Asha Pharmacy", "active")
    }
    assert load(db, [], later + timedelta(days=30)) == (0, 0)
    assert load(db, ELEMENTS, later + timedelta(days=60)) == (3, 0)  # back on the map


def test_only_indian_regions_reach_the_query():
    assert '"IN-OD"' in places.overpass_query("IN-OD")
    for bad in ('IN-"];', "US-CA", "IN-", ""):
        with pytest.raises(ValueError):
            places.overpass_query(bad)
