"""Write the OpenAPI schema to a file without starting a server.

Used by the frontend to generate TypeScript types (``pnpm generate:api``).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from app.core.config import Environment, Settings
from app.main import create_app


def main() -> None:
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("openapi.json")
    app = create_app(Settings(environment=Environment.TEST, log_level="WARNING"))
    target.write_text(json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"OpenAPI schema written to {target}")


if __name__ == "__main__":
    main()
