"""V3 feature flags (spec 05 §15.2).

Each V3 module ships behind a flag so unfinished work can be merged and deployed switched off.
Flags are plain settings (FEATURE_<NAME>=true/false). A module guards its router with
``dependencies=[Depends(require_feature("family"))]``; while the flag is off every route answers
404 FEATURE_DISABLED, and clients read GET /api/v1/meta/features to hide the entry points.
"""

from fastapi import APIRouter, Request

from app.core.config import Settings
from app.core.errors import AppError

FEATURES: tuple[str, ...] = ("timeline", "documents", "family", "health_devices", "analytics")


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
