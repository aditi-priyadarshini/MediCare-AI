"""V3 feature flags (spec 05 §15.2).

Each V3 module ships behind a flag so unfinished work can be merged and deployed switched off.
Flags are plain settings (FEATURE_<NAME>=true/false). A module guards its router with
``dependencies=[Depends(require_feature("family"))]``; while the flag is off every route answers
404 FEATURE_DISABLED, and clients read GET /api/v1/meta/features to hide the entry points.
"""

from fastapi import APIRouter, Request

from app.core.config import Settings
from app.core.errors import AppError

CLIENT_UPGRADE_MESSAGE = "This version of the app is too old. Update it to continue."

FEATURES: tuple[str, ...] = (
    "timeline",
    "data_export",
    "search",
    "ai_company_consent",
    "documents",
    "family",
    "health_devices",
    "analytics",
    "preparation",
    "visits",
    "dependents",
)


def enabled_features(settings: Settings) -> dict[str, bool]:
    return {name: bool(getattr(settings, f"feature_{name}")) for name in FEATURES}


def require_feature(name: str):
    if name not in FEATURES:
        raise ValueError(f"unknown feature flag: {name}")

    def dependency(request: Request) -> None:
        if not getattr(request.app.state.settings, f"feature_{name}"):
            raise AppError(404, "FEATURE_DISABLED", "This feature is not available yet.")

    return dependency


router = APIRouter(prefix="/meta", tags=["meta"])


@router.get("/features")
def list_features(request: Request) -> dict[str, dict[str, bool]]:
    """Which V3 features are switched on. Public: flags carry no user data."""
    return {"features": enabled_features(request.app.state.settings)}


def parse_version(value: str | None) -> tuple[int, ...] | None:
    """ "1.2.3" (or "1.2.3-beta") -> (1, 2, 3). None when it is not a version."""
    parts = (value or "").split("-", 1)[0].split(".")
    if len(parts) != 3 or not all(p.isascii() and p.isdigit() and len(p) < 6 for p in parts):
        return None
    return tuple(int(p) for p in parts)


def client_too_old(settings: Settings, platform: str | None, version: str | None) -> bool:
    """Only a client that identifies itself can be refused: this is compatibility, not security."""
    if platform != "android":
        return False
    parsed = parse_version(version)
    return parsed is not None and parsed < parse_version(settings.android_min_version)


@router.get("/client-config")
def client_config(request: Request) -> dict[str, dict[str, str]]:
    """Supported app versions, so an installed app can ask for an update. Public and static."""
    settings = request.app.state.settings
    return {
        "android": {
            "min_supported_version": settings.android_min_version,
            "latest_version": settings.android_latest_version,
        }
    }
