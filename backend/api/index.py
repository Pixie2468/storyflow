"""Vercel serverless ASGI entrypoint for StoryVerse FastAPI backend."""

from __future__ import annotations

import sys
from pathlib import Path

# Ensure `src/` is importable on Vercel's Python runtime.
SRC_DIR = Path(__file__).resolve().parent.parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from storyverse.main import app  # noqa: E402, F401
