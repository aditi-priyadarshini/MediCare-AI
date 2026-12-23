"""Malware scanning of uploads through ClamAV's TCP protocol (INSTREAM).

Fails closed: once CLAMAV_HOST is set, a file that could not be scanned is refused rather than
stored as if it were clean. Without CLAMAV_HOST nothing is scanned, and the admin System page
says so. File names and contents are never logged.
"""

import logging
import socket
import struct
from typing import Protocol

from app.core.config import Settings
from app.core.errors import AppError

log = logging.getLogger("app.scanning")
CHUNK = 64 * 1024


class ScannerUnavailable(Exception):
    pass


class FileScanner(Protocol):
    def is_clean(self, data: bytes) -> bool: ...

    def ping(self) -> bool: ...


class ClamAvScanner:
    def __init__(self, host: str, port: int, timeout: float):
        self.address, self.timeout = (host, port), timeout

    def _exchange(self, parts) -> str:
        try:
            with socket.create_connection(self.address, timeout=self.timeout) as conn:
                for part in parts:
                    conn.sendall(part)
                reply = b""
                while not reply.endswith(b"\0"):
                    chunk = conn.recv(4096)
                    if not chunk:
                        break
                    reply += chunk
        except OSError as exc:
            raise ScannerUnavailable(type(exc).__name__) from exc
        return reply.rstrip(b"\0").decode("utf-8", "replace")

    def is_clean(self, data: bytes) -> bool:
        def frames():
            yield b"zINSTREAM\0"
            for i in range(0, len(data), CHUNK):
                part = data[i : i + CHUNK]
                yield struct.pack(">I", len(part)) + part
            yield struct.pack(">I", 0)

        reply = self._exchange(frames())
        if reply.endswith(" OK"):
            return True
        if reply.endswith(" FOUND"):
            return False
        raise ScannerUnavailable("unexpected_reply")

    def ping(self) -> bool:
        try:
            return self._exchange([b"zPING\0"]) == "PONG"
        except ScannerUnavailable:
            return False


def build_scanner(settings: Settings) -> FileScanner | None:
    if not settings.clamav_host:
        return None
    return ClamAvScanner(
        settings.clamav_host, settings.clamav_port, settings.clamav_timeout_seconds
    )


def require_clean(scanner: FileScanner | None, data: bytes) -> None:
    if scanner is None:
        return
    try:
        clean = scanner.is_clean(data)
    except ScannerUnavailable as exc:
        log.error("file_scan_unavailable", extra={"event": str(exc)})
        raise AppError(
            503,
            "FILE_SCAN_UNAVAILABLE",
            "Files can't be checked for viruses right now, so nothing was saved. Try again soon.",
        ) from exc
    if not clean:
        log.warning("file_scan_rejected")
        raise AppError(
            422,
            "MALWARE_DETECTED",
            "This file was blocked because it looks unsafe. It was not saved.",
        )
