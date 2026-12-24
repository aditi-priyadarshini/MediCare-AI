"""Pharmacies, hospitals and clinics from OpenStreetMap, stored in our own directory.

The whole region is fetched ahead of time (app/scripts/import_places.py), so a person's search and
location never leave this server. Entries are what volunteers put on the map: they are labelled with
their source and age, and nothing is filled in that the map does not say.

Data (c) OpenStreetMap contributors, Open Database Licence: the source line of every entry says so.
"""

import uuid
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.discovery.models import Doctor, Pharmacy, ProviderSource
from app.discovery.service import haversine_km

OSM_NAME = "OpenStreetMap"
STALE_AFTER_HOURS = 24 * 120  # the import is meant to run every month or so
DEMO_LICENCE = "Synthetic demo data"
KINDS = {"pharmacy": "pharmacy", "hospital": "hospital", "clinic": "clinic", "doctors": "clinic"}
TOWN_WITHIN_KM = 40.0
BATCH = 500


@dataclass(frozen=True)
class Town:
    name: str
    lat: float
    lon: float


def overpass_query(region: str) -> str:
    """Everything needed for one region ("IN-OD"), as points."""
    if not (len(region) in (5, 6) and region[:3] == "IN-" and region[3:].isalnum()):
        raise ValueError(f"not an Indian region code: {region}")
    return (
        f'[out:json][timeout:120];area["ISO3166-2"="{region}"]->.a;('
        'nwr(area.a)["amenity"~"^(pharmacy|hospital|clinic|doctors)$"]["name"];'
        'node(area.a)["place"~"^(city|town)$"]["name"];);out center tags;'
    )


def _clean(value: str | None, limit: int) -> str | None:
    text = " ".join((value or "").split())
    return text[:limit] or None


def _point(e: dict) -> tuple[float, float] | None:
    at = e if "lat" in e else e.get("center") or {}
    return (round(at["lat"], 6), round(at["lon"], 6)) if "lat" in at and "lon" in at else None


def _english(tags: dict) -> str | None:
    return _clean(tags.get("name:en") or tags.get("name"), 200)


def _nearest(towns: list[Town], lat: float, lon: float) -> str | None:
    # One degree of latitude is 111 km: skip the exact sum for towns that cannot be near enough.
    near = [t for t in towns if abs(t.lat - lat) < 0.4]
    best = min(near, key=lambda t: haversine_km(lat, lon, t.lat, t.lon), default=None)
    if best is None or haversine_km(lat, lon, best.lat, best.lon) > TOWN_WITHIN_KM:
        return None
    return best.name


def _address(tags: dict, near: str | None) -> str:
    street = " ".join(filter(None, (tags.get("addr:housenumber"), tags.get("addr:street"))))
    parts = [
        tags.get("addr:full"),
        street,
        tags.get("addr:place"),
        tags.get("addr:suburb") or tags.get("addr:neighbourhood"),
    ]
    text = _clean(", ".join(p for p in parts if p), 300)
    if text:
        return text
    return (
        f"Near {near}. No street address on the map." if near else "No street address on the map."
    )


def rows(elements: list[dict], state: str) -> Iterator[dict]:
    """Map entries as directory rows. Entries without a name or a place are left out."""
    towns = [
        Town(name, *point)
        for e in elements
        if e.get("tags", {}).get("place") and (name := _english(e["tags"])) and (point := _point(e))
    ]
    for e in elements:
        tags = e.get("tags", {})
        kind, name, point = KINDS.get(tags.get("amenity", "")), _english(tags), _point(e)
        if not (kind and name and point):
            continue
        near = _nearest(towns, *point)
        city = _clean(tags.get("addr:city") or near or tags.get("addr:district"), 100)
        if city is None:
            continue
        phone = tags.get("phone") or tags.get("contact:phone") or tags.get("contact:mobile")
        postcode = _clean(tags.get("addr:postcode"), 12)
        yield {
            "kind": kind,
            "external_ref": f"osm:{e['type']}/{e['id']}",
            "name": name,
            "address_line": _address(tags, near),
            "city": city,
            "state": state,
            "postal_code": postcode,
            "latitude": point[0],
            "longitude": point[1],
            "phone": _clean((phone or "").split(";")[0], 24),
            "hours_text": _clean(tags.get("opening_hours"), 200),
        }


def _source(db: Session, now: datetime) -> ProviderSource:
    today = now.date()
    found = db.scalar(
        select(ProviderSource).where(
            ProviderSource.name == OSM_NAME,
            ProviderSource.kind == "directory",
            ProviderSource.retrieved_on == today,
        )
    )
    if found:
        return found
    source = ProviderSource(
        name=OSM_NAME,
        publisher="OpenStreetMap contributors",
        url="https://www.openstreetmap.org/copyright",
        licence="ODbL 1.0",
        jurisdiction="IN",
        kind="directory",
        retrieved_on=today,
        stale_after_hours=STALE_AFTER_HOURS,
    )
    db.add(source)
    db.flush()
    return source


def _batches(items: Iterable[dict]) -> Iterator[list[dict]]:
    batch: list[dict] = []
    for item in items:
        batch.append(item)
        if len(batch) == BATCH:
            yield batch
            batch = []
    if batch:
        yield batch


def store(
    db: Session, items: Iterable[dict], state: str, now: datetime | None = None
) -> tuple[int, int]:
    """Adds and updates one region's entries; those gone from the map are retired.
    Returns (stored, retired). Entries that somebody else entered are never touched."""
    now = now or datetime.now(UTC)
    source = _source(db, now)
    stored = 0
    fields = ("kind", "name", "address_line", "city", "state", "postal_code", "latitude",
              "longitude", "phone", "hours_text", "source_id", "source_observed_at",
              "status")  # fmt: skip
    for batch in _batches(items):
        values = [
            row
            | {
                "id": uuid.uuid4(),
                "source_id": source.id,
                "source_observed_at": now,
                "verification_status": "source_listed",
                "status": "active",
            }
            for row in batch
        ]
        stmt = insert(Pharmacy).values(values)
        db.execute(
            stmt.on_conflict_do_update(
                index_elements=["external_ref"],
                set_={f: stmt.excluded[f] for f in fields} | {"updated_at": func.now()},
            )
        )
        stored += len(batch)
    gone = 0
    if stored:  # an empty answer is a failure of the map service, not an empty state
        gone = db.execute(
            update(Pharmacy)
            .where(
                Pharmacy.external_ref.like("osm:%"),
                Pharmacy.state == state,
                Pharmacy.source_observed_at < now,
                Pharmacy.status == "active",
            )
            .values(status="retired")
        ).rowcount
    return stored, gone


def retire_demo(db: Session) -> int:
    """Takes the made-up entries of the first releases out of every search."""
    demo = select(ProviderSource.id).where(ProviderSource.licence == DEMO_LICENCE)
    return sum(
        db.execute(
            update(model)
            .where(model.source_id.in_(demo), model.status == "active")
            .values(status="retired")
        ).rowcount
        for model in (Pharmacy, Doctor)
    )
