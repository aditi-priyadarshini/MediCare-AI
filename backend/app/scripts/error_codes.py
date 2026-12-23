"""Write the error-code catalogue for the web client: python -m app.scripts.error_codes"""

from pathlib import Path

from app.core.error_codes import to_typescript

TARGET = Path(__file__).resolve().parents[3] / "frontend" / "lib" / "error-codes.ts"


def main() -> int:
    TARGET.write_text(to_typescript(), encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
