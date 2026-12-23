"""Making, keeping and deleting data exports.

The API process builds the ZIP after answering the request, because it is the one container that
holds the uploaded files. A restart during a build leaves a row behind that is marked as failed
later, and the person can ask again.
"""

import asyncio
import json
import logging
import shutil
import uuid
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session, sessionmaker

from app.audit.service import record
from app.core.storage import LocalFileStore, safe_display_name
from app.exports import content
from app.exports.models import DataExport
from app.records.models import HealthRecord

log = logging.getLogger("app.exports")

KEEP_FOR = timedelta(days=7)
LINK_FOR = timedelta(minutes=5)
STUCK_AFTER = timedelta(minutes=30)
SPARE_BYTES = 200 * 1024 * 1024  # never fill the disk that uploads need
PURGE_EVERY_SECONDS = 3600


class NotEnoughSpace(Exception):  # noqa: N818
    pass


def now() -> datetime:
    return datetime.now(UTC)


def path_for(storage_dir: str, key: str) -> Path:
    return Path(storage_dir).resolve() / "exports" / f"{uuid.UUID(key).hex}.zip"


def _document_name(row: HealthRecord) -> str:
    day = row.record_date.isoformat() if row.record_date else "undated"
    return f"documents/{day}_{row.id.hex[:8]}_{safe_display_name(row.file_name, 'file')}"


def write_zip(db: Session, user_id: uuid.UUID, target: Path, store: LocalFileStore) -> None:
    made_at = now()
    rows = db.scalars(
        select(HealthRecord)
        .where(HealthRecord.patient_user_id == user_id, HealthRecord.file_key.is_not(None))
        .order_by(HealthRecord.id)
    ).all()
    needed = sum(r.file_size or 0 for r in rows) + SPARE_BYTES
    if shutil.disk_usage(target.parent).free < needed:
        raise NotEnoughSpace
    files, missing = {}, []
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for r in rows:
            name = _document_name(r)
            try:  # PDFs and photos are compressed already
                z.write(store.path(r.file_key), name, compress_type=zipfile.ZIP_STORED)
                files[str(r.id)] = name
            except OSError:
                missing.append(safe_display_name(r.file_name, "file"))
        data = content.collect(db, user_id)
        for r in data["health_records"]:
            r["file_in_this_export"] = files.get(r["id"])
        document = {
            "schema_version": content.SCHEMA_VERSION,
            "generated_at": made_at.isoformat(),
            "data": data,
        }
        z.writestr("export.json", json.dumps(document, indent=1, ensure_ascii=False))
        bundle = content.fhir_bundle(data, files, made_at)
        z.writestr("fhir/bundle.json", json.dumps(bundle, indent=1, ensure_ascii=False))
        z.writestr("health-summary.html", content.summary_page(db, user_id, made_at))
        # The byte-order mark makes Excel read the file as UTF-8.
        z.writestr("timeline.csv", "\ufeff" + content.timeline_csv(db, user_id))
        z.writestr("README.txt", content.readme(made_at, missing))


def build(sessions: sessionmaker[Session], storage_dir: str, export_id: uuid.UUID) -> None:
    """Runs after the response. Never raises: the outcome is in the row."""
    with sessions() as db:
        user_id = db.scalar(
            update(DataExport)
            .where(DataExport.id == export_id, DataExport.status == "pending")
            .values(status="running")
            .returning(DataExport.user_id)
        )
        db.commit()
    if user_id is None:
        return
    key = uuid.uuid4().hex
    final = path_for(storage_dir, key)
    part = final.with_suffix(".part")
    try:
        final.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with sessions() as db:
            # One consistent moment, even if the person keeps using the app meanwhile.
            db.connection(execution_options={"isolation_level": "REPEATABLE READ"})
            write_zip(db, user_id, part, LocalFileStore(storage_dir))
        part.replace(final)
        values = {
            "status": "ready",
            "file_key": key,
            "file_size": final.stat().st_size,
            "completed_at": now(),
            "expires_at": now() + KEEP_FOR,
        }
    except Exception as exc:
        name = type(exc).__name__
        log.error("data_export_failed", extra={"event": name})
        values = {"status": "failed", "error": name[:80], "completed_at": now()}
    finally:
        part.unlink(missing_ok=True)
    with sessions() as db:
        kept = db.execute(
            update(DataExport)
            .where(DataExport.id == export_id, DataExport.status == "running")
            .values(**values)
        ).rowcount
        if kept and values["status"] == "ready":
            record(db, "security.data_export_ready", actor_user_id=user_id,
                   resource_type="data_export", resource_id=export_id)  # fmt: skip
        db.commit()
    if not kept:  # given up as stuck in the meantime
        final.unlink(missing_ok=True)


def expire(db: Session, storage_dir: str, *conditions) -> int:
    """Delete the ZIPs of matching finished exports. The caller commits."""
    rows = db.scalars(
        select(DataExport)
        .where(DataExport.status == "ready", *conditions)
        .with_for_update(skip_locked=True)
    ).all()
    for row in rows:
        path_for(storage_dir, row.file_key).unlink(missing_ok=True)
        row.status, row.file_key, row.link_hash = "expired", None, None
    return len(rows)


def purge(sessions: sessionmaker[Session], storage_dir: str) -> int:
    """Old exports go, and builds that a restart interrupted are marked as failed."""
    with sessions() as db:
        gone = expire(db, storage_dir, DataExport.expires_at <= now())
        db.execute(
            update(DataExport)
            .where(
                DataExport.status.in_(("pending", "running")),
                DataExport.updated_at < now() - STUCK_AFTER,
            )
            .values(status="failed", error="Interrupted", completed_at=now())
        )
        known = {
            path_for(storage_dir, key).name
            for key in db.scalars(select(DataExport.file_key).where(DataExport.status == "ready"))
        }
        db.commit()
    # Files nobody can reach any more, for example after a crash. Fresh ones may be in the making.
    folder = path_for(storage_dir, uuid.uuid4().hex).parent
    limit = (now() - STUCK_AFTER).timestamp()
    for path in folder.glob("*") if folder.is_dir() else ():
        if path.name not in known and path.stat().st_mtime < limit:
            path.unlink(missing_ok=True)
    return gone


async def purge_forever(sessions: sessionmaker[Session], storage_dir: str) -> None:
    while True:
        try:
            await asyncio.to_thread(purge, sessions, storage_dir)
        except Exception as exc:  # try again next time
            log.error("data_export_purge_failed", extra={"event": type(exc).__name__})
        await asyncio.sleep(PURGE_EVERY_SECONDS)


def latest(db: Session, user_id: uuid.UUID) -> DataExport | None:
    return db.scalar(
        select(DataExport)
        .where(DataExport.user_id == user_id)
        .order_by(DataExport.created_at.desc(), DataExport.id)
        .limit(1)
    )


def use_link(db: Session, user_id: uuid.UUID, link_hash: str) -> DataExport | None:
    """Uses the link up in the same statement that checks it, so it can only work once."""
    return db.scalar(
        update(DataExport)
        .where(
            DataExport.user_id == user_id,
            DataExport.link_hash == link_hash,
            DataExport.link_expires_at > func.now(),
            DataExport.status == "ready",
            or_(DataExport.expires_at.is_(None), DataExport.expires_at > func.now()),
        )
        .values(link_hash=None, link_expires_at=None, last_downloaded_at=func.now())
        .returning(DataExport)
    )
