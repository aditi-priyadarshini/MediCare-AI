"""Fill the care directory with real pharmacies, hospitals and clinics from OpenStreetMap.

    python -m app.scripts.import_places IN-OD IN-WB     # these states
    python -m app.scripts.import_places --all           # every state and union territory
    python -m app.scripts.import_places --all --only-missing    # go on after an interruption

One region at a time, with a pause between them: the map service is shared and free. After the first
region has been stored, the made-up demonstration entries are retired. Run it again every month.
"""

import argparse
import sys
import time

import httpx
from sqlalchemy import exists, select

import app.models  # noqa: F401  (registers every table: rules point to users)
from app.core.config import get_settings
from app.core.db import make_engine, make_sessionmaker
from app.discovery import places
from app.discovery.models import Pharmacy

URL = "https://overpass-api.de/api/interpreter"
STATES = {
    "IN-AN": "Andaman and Nicobar Islands", "IN-AP": "Andhra Pradesh", "IN-AR": "Arunachal Pradesh",
    "IN-AS": "Assam", "IN-BR": "Bihar", "IN-CH": "Chandigarh", "IN-CG": "Chhattisgarh",
    "IN-DH": "Dadra and Nagar Haveli and Daman and Diu", "IN-DL": "Delhi", "IN-GA": "Goa",
    "IN-GJ": "Gujarat", "IN-HR": "Haryana", "IN-HP": "Himachal Pradesh",
    "IN-JK": "Jammu and Kashmir", "IN-JH": "Jharkhand", "IN-KA": "Karnataka", "IN-KL": "Kerala",
    "IN-LA": "Ladakh", "IN-LD": "Lakshadweep", "IN-MP": "Madhya Pradesh", "IN-MH": "Maharashtra",
    "IN-MN": "Manipur", "IN-ML": "Meghalaya", "IN-MZ": "Mizoram", "IN-NL": "Nagaland",
    "IN-OD": "Odisha", "IN-PY": "Puducherry", "IN-PB": "Punjab", "IN-RJ": "Rajasthan",
    "IN-SK": "Sikkim", "IN-TN": "Tamil Nadu", "IN-TS": "Telangana", "IN-TR": "Tripura",
    "IN-UP": "Uttar Pradesh", "IN-UK": "Uttarakhand", "IN-WB": "West Bengal",
}  # fmt: skip


def fetch(region: str) -> list[dict]:
    for attempt in range(4):
        r = httpx.post(
            URL,
            data={"data": places.overpass_query(region)},
            headers={"User-Agent": "care-directory-import/1.0"},
            timeout=180,
        )
        if r.status_code in (429, 502, 503, 504):  # busy: wait for a free slot
            time.sleep(30 * (attempt + 1))
            continue
        r.raise_for_status()
        body = r.json()
        if "error" in (body.get("remark") or ""):
            raise RuntimeError(body["remark"])
        return body["elements"]
    raise RuntimeError("the map service stayed busy")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("regions", nargs="*", choices=[*STATES, []], metavar="IN-XX")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--only-missing", action="store_true")
    args = parser.parse_args()
    regions = list(STATES) if args.all else args.regions
    if not regions:
        parser.error("name at least one region, or --all")

    failed = []
    with make_sessionmaker(make_engine(get_settings().database_url))() as db:
        for region in regions:
            state = STATES[region]
            has = exists().where(Pharmacy.state == state, Pharmacy.external_ref.is_not(None))
            if args.only_missing and db.scalar(select(has)):
                continue
            try:
                stored, gone = places.store(db, places.rows(fetch(region), state), state)
                demo = places.retire_demo(db) if stored else 0
                db.commit()
                print(
                    f"{region} {state}: {stored} stored, {gone} retired, {demo} demo entries gone"
                )
            except (httpx.HTTPError, RuntimeError) as e:
                db.rollback()
                failed.append(region)
                print(f"{region} {state}: FAILED ({type(e).__name__}: {e})", file=sys.stderr)
            sys.stdout.flush()
            time.sleep(5)
    if failed:
        print("Run again for: " + " ".join(failed), file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
