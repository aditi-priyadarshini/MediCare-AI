"""Fill the Safety Checker with passages from official US medicine labels (openFDA).

    python -m app.scripts.import_labels

Takes a few minutes. Everything is stored in one step at the end, so an interrupted run changes
nothing. Only medicine names from our own list are sent; nothing about any person. If too many
labels cannot be fetched, the old data stays. Run it again every month.
"""

import sys
import time
from concurrent.futures import ThreadPoolExecutor

import httpx

import app.models  # noqa: F401  (registers every table: rules point to users)
from app.core.config import get_settings
from app.core.db import make_engine, make_sessionmaker
from app.safety import labels

URL = "https://api.fda.gov/drug/label.json"
RX = 'openfda.product_type:"HUMAN PRESCRIPTION DRUG"'
KINDS = (f"{RX} AND _exists_:drug_interactions", RX, 'openfda.product_type:"HUMAN OTC DRUG"')
MAX_MISSING = 0.25


def fetch(client: httpx.Client, known: labels.Known) -> labels.Label | None:
    """None when openFDA has no label for this medicine alone; raises when it cannot be asked."""
    for extra in KINDS:
        search = f'openfda.generic_name:"{known.us}" AND {extra}'
        for attempt in range(4):
            r = client.get(
                URL, params={"search": search, "limit": 8, "sort": "effective_time:desc"}
            )
            if r.status_code != 429 and r.status_code < 500:
                break
            time.sleep(10 * (attempt + 1))
        if r.status_code == 404:  # openFDA's way of saying "no results"
            continue
        r.raise_for_status()
        if label := labels.pick(r.json()["results"], known.us):
            return label
    return None


def main() -> int:
    found, failed = {}, []

    def one(client, known):
        try:
            return known, fetch(client, known), None
        except (httpx.HTTPError, ValueError, KeyError) as e:
            return known, None, e

    with httpx.Client(timeout=30) as client, ThreadPoolExecutor(3) as pool:
        for known, label, error in pool.map(lambda k: one(client, k), labels.KNOWN):
            if label:
                found[known.name] = label
            elif error:
                failed.append(known.name)
                print(f"{known.name}: FAILED ({type(error).__name__})", file=sys.stderr)
            else:
                print(f"{known.name}: no US label of its own", flush=True)
    if len(failed) > MAX_MISSING * len(labels.KNOWN):
        print("Too many labels are missing: nothing was changed.", file=sys.stderr)
        return 1
    with make_sessionmaker(make_engine(get_settings().database_url))() as db:
        count = labels.store(db, found)
        db.commit()
    print(f"{len(found)} labels stored: " + ", ".join(f"{n} {k}" for k, n in count.items()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
