"""Application settings, validated at startup (fail fast on unsafe configuration)."""

import re
from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_SECRET = "dev-only-insecure-secret-change-me-0123456789"  # noqa: S105 - dev default, rejected in production


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    log_level: str = "INFO"
    database_url: str = "postgresql+psycopg://medicare:medicare@localhost:5432/medicare"
    secret_key: str = DEV_SECRET

    # Comma-separated list of browser origins allowed to make state-changing requests.
    frontend_origins: str = "http://localhost:3000"

    # Sessions / cookies
    session_ttl_hours: int = 168
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict"] = "lax"
    session_cookie_name: str = "mc_session"

    # Email verification / OTP
    require_email_verification: bool = True
    otp_ttl_minutes: int = 10
    otp_max_attempts: int = 5
    otp_resend_cooldown_seconds: int = 60

    # Email delivery
    email_backend: Literal["smtp", "memory"] = "smtp"
    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_from: str = "MediCare AI <no-reply@medicare.local>"
    # Authenticated SMTP (Zoho etc.). Leave username/password unset for a local relay or Mailpit.
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_security: Literal["none", "starttls", "ssl"] = "none"

    # Google OAuth (optional; the endpoints report "unavailable" when unset)
    google_client_id: str | None = None
    google_client_secret: str | None = None
    google_redirect_uri: str = "http://localhost:3000/api/v1/auth/google/callback"

    rate_limit_enabled: bool = True
    # Redis (V3). Shared rate limits across processes now; the job queue later. Unset = in-process
    # limits (fine for one process in development/tests); production logs a warning until it is set.
    redis_url: str | None = None

    # V3 feature flags (see app/core/features.py). A flag that is off hides the feature's routes
    # (FEATURE_DISABLED) and clients hide its entry points. Remove a flag once its feature has
    # been on in production for a full release.
    feature_timeline: bool = False
    feature_data_export: bool = False
    feature_search: bool = False
    feature_ai_company_consent: bool = False
    feature_documents: bool = False
    feature_family: bool = False
    feature_health_devices: bool = False
    feature_analytics: bool = False
    feature_preparation: bool = False
    feature_visits: bool = False
    # Profiles for children without a login. Needs feature_family. Not complete, and the age rule
    # needs a legal review before it is relied on (spec 05 §4.4.1): keep it off.
    feature_dependents: bool = False
    dependent_adult_age: int = Field(default=18, ge=1, le=30)

    # Uploaded records (PDF / PNG / JPEG)
    storage_dir: str = "./storage"
    max_upload_bytes: int = 10 * 1024 * 1024

    # Malware scanning of uploads (ClamAV, TCP). Unset = uploads are not scanned; once set, an
    # upload that cannot be scanned is refused.
    clamav_host: str | None = None
    clamav_port: int = 3310
    clamav_timeout_seconds: float = 20

    # Administrators must have two-step sign-in before any /admin route answers.
    admin_mfa_required: bool = False

    # Android app compatibility (spec 05 §15.3). Older apps get CLIENT_UPGRADE_REQUIRED.
    android_min_version: str = "0.0.0"
    android_latest_version: str = "1.0.0"

    # Scan-to-fill: read a photo or PDF of a report on this server (Tesseract, no third party) and
    # pre-fill the record and lab forms. Nothing is stored by a scan; the patient reviews and saves.
    scan_enabled: bool = True
    tesseract_cmd: str = "tesseract"
    ocr_languages: str = "eng"  # e.g. "eng+hin" if those Tesseract language packs are installed
    scan_timeout_seconds: int = 45
    scan_max_pages: int = 5
    scan_max_pixels: int = 40_000_000
    scan_requests_per_minute: int = 10

    # Reminder worker (python -m app.scripts.run_worker)
    worker_interval_seconds: int = 60
    # Let the Celery job queue run the reminder rounds instead (needs REDIS_URL and a running
    # queue process, see app/jobs/celery_app.py). Off = the plain worker loop.
    queue_reminders: bool = False

    # Prometheus metrics at /metrics, for a scraper that sends this as a bearer token.
    # Unset = the address answers 404.
    metrics_token: str | None = None

    # Reminder calls (WebRTC). Off by default. A call is a push to the patient's phone app that
    # rings like an incoming call; once answered, the app and this server set up a WebRTC audio
    # session and the server speaks the reminder. The push never contains a medicine name.
    calls_enabled: bool = False
    call_ring_seconds: int = 45  # how long the phone rings before the call counts as missed
    call_max_attempts: int = 2  # rings per dose (a declined call is never retried)
    call_retry_after_seconds: int = 180  # wait after a missed/failed ring before ringing again
    call_max_age_minutes: int = 20  # don't ring for a dose that was due longer ago than this
    call_session_max_seconds: int = 300  # hard cap on an answered call
    call_ticket_ttl_seconds: int = 60  # lifetime of the one-shot signalling ticket
    device_stale_days: int = 60  # devices not seen for this long are not rung
    # ICE. TURN uses coturn's REST-API scheme (`use-auth-secret`): short-lived credentials are
    # derived from TURN_SECRET and never stored. TURN_URLS is comma-separated, e.g.
    # "turn:turn.example.org:3478?transport=udp,turns:turn.example.org:5349?transport=tcp".
    stun_urls: str = "stun:stun.l.google.com:19302"
    turn_urls: str = ""
    turn_secret: str | None = None
    turn_credential_ttl_seconds: int = 600
    # Server-side text-to-speech, run without a shell: the command is split with shlex, "{out}"
    # is replaced by a WAV path and the text arrives on stdin. Example with Piper:
    #   piper --model /models/en_US-lessac-medium.onnx --output_file {out}
    # Unset: the server sends no audio and the app reads the reminder with the phone's own voice.
    tts_command: str | None = None
    tts_timeout_seconds: int = 20
    # Android push (Firebase Cloud Messaging HTTP v1)
    fcm_project_id: str | None = None
    fcm_service_account_file: str | None = None
    # iOS VoIP push (APNs). The .p8 key must be allowed for the app's bundle id.
    apns_key_file: str | None = None
    apns_key_id: str | None = None
    apns_team_id: str | None = None
    apns_bundle_id: str | None = None
    apns_sandbox: bool = False

    # AI assistant (Phase 5). "none" = no model: the assistant lists the matching records
    # itself ("evidence only"). Only structured, de-identified evidence is ever sent out.
    # LLM_PROVIDER is "none" or an ordered, comma-separated chain, e.g. "gemini,nvidia,openrouter":
    # the first that answers is used, the next is tried on failure. Built-in names: anthropic,
    # gemini, nvidia, openrouter, openai, groq, plus any name from LLM_CUSTOM_PROVIDERS.
    # Each needs <NAME>_API_KEY and <NAME>_MODEL (anthropic uses LLM_API_KEY / LLM_MODEL).
    # Model names change often: set the ones your account can use.
    llm_provider: str = "none"
    llm_api_key: str | None = None  # Anthropic key (kept for backward compatibility)
    llm_model: str = "claude-sonnet-5-5"  # Anthropic model
    anthropic_api_key: str | None = None
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-2.5-flash"
    gemini_base_url: str | None = None
    nvidia_api_key: str | None = None
    nvidia_model: str = "meta/llama-3.1-70b-instruct"
    nvidia_base_url: str | None = None  # set to your own NIM, e.g. http://localhost:8000/v1
    openrouter_api_key: str | None = None
    openrouter_model: str = "openrouter/auto"
    openrouter_base_url: str | None = None
    openai_api_key: str | None = None
    openai_model: str = "gpt-4o-mini"
    openai_base_url: str | None = None
    groq_api_key: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"
    groq_base_url: str | None = None
    # JSON list for anything else, e.g.
    # [{"name":"local","kind":"openai_compatible","base_url":"http://localhost:11434/v1","model":"llama3.1"}]
    llm_custom_providers: list[dict] = []
    llm_failure_threshold: int = 3  # failures in a row before a provider is skipped...
    llm_cooldown_seconds: int = 60  # ...for this long
    llm_timeout_seconds: int = 30
    llm_max_output_tokens: int = 700
    # Cost per company and month; see app/assistant/spend.py. Empty = counted, never stopped.
    llm_prices_usd_per_million: str = ""
    llm_monthly_limit_usd: str = ""
    assistant_requests_per_minute: int = 20
    # Prototype "open mode": the model answers any health question (including OTC suggestions
    # based on the patient's current medicines), pictures go to the model, and the evidence-only
    # rules are off. Off by default since V3 (evidence-only is the safe default); set
    # ASSISTANT_OPEN_MODE=true deliberately to turn it on, e.g. for a demo.
    assistant_open_mode: bool = False
    open_max_output_tokens: int = 1500
    max_image_bytes: int = 5 * 1024 * 1024

    # Sharing (Phase 8): how long a recipient's verified view session lasts. The grant itself is
    # re-checked on every request, so revoking ends access immediately regardless of this.
    share_view_ttl_seconds: int = 900

    @property
    def allowed_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.frontend_origins.split(",") if o.strip()]

    @property
    def frontend_base_url(self) -> str:
        return self.allowed_origins[0]

    @property
    def ice_stun(self) -> list[str]:
        return [u.strip() for u in self.stun_urls.split(",") if u.strip()]

    @property
    def ice_turn(self) -> list[str]:
        return [u.strip() for u in self.turn_urls.split(",") if u.strip()]

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @field_validator("android_min_version", "android_latest_version")
    @classmethod
    def _plain_version(cls, v: str) -> str:
        if not re.fullmatch(r"\d+\.\d+\.\d+", v):
            raise ValueError("must look like 1.2.3")
        return v

    @model_validator(mode="after")
    def _check_safety(self) -> "Settings":
        if len(self.secret_key) < 32:
            raise ValueError("SECRET_KEY must be at least 32 characters")
        if self.environment == "production":
            if self.secret_key == DEV_SECRET:
                raise ValueError("SECRET_KEY must be changed in production")
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production")
            if self.email_backend == "memory":
                raise ValueError("EMAIL_BACKEND=memory is not allowed in production")
        if self.queue_reminders and not self.redis_url:
            raise ValueError("REDIS_URL is required when QUEUE_REMINDERS=true")
        if self.metrics_token and len(self.metrics_token) < 24:
            raise ValueError("METRICS_TOKEN must be at least 24 characters")
        if bool(self.smtp_username) != bool(self.smtp_password):
            raise ValueError("SMTP_USERNAME and SMTP_PASSWORD must be set together")
        if self.smtp_username and self.smtp_security == "none":
            raise ValueError("SMTP_SECURITY must be starttls or ssl when SMTP_USERNAME is set")
        if self.calls_enabled and self.environment == "production":
            if not self.turn_urls or not self.turn_secret:
                raise ValueError("TURN_URLS and TURN_SECRET are required when CALLS_ENABLED=true")
        from app.assistant.provider import resolve_specs  # fail fast on a bad provider chain
        from app.assistant.spend import rules

        rules(self, resolve_specs(self))
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
