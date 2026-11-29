"""`python -m app` lance le serveur monolithique."""
from __future__ import annotations

import os

import uvicorn

from . import config


def main() -> None:
    uvicorn.run(
        "app.main:app",
        host=config.HOST,
        port=config.PORT,
        reload=os.environ.get("ERE_RELOAD") == "1",
        log_level="info",
    )


if __name__ == "__main__":
    main()
