import os

# release builds pass the git tag in PANEL_VERSION
__version__ = os.getenv("PANEL_VERSION", "").lstrip("v") or "1.0.10"
