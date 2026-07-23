"""
ClipEdit Android Launcher
Starts the FastAPI server in a background thread.
Called from MainActivity.kt via Chaquopy.
"""

import os
import sys
import threading

# Ensure upload directories exist
upload_dir = os.environ.get("UPLOAD_DIR", "/data/data/com.clipedit.android/files/uploads")
os.makedirs(upload_dir, exist_ok=True)

# Add the Python source dir to sys.path for module imports
python_src = os.path.dirname(os.path.abspath(__file__))
if python_src not in sys.path:
    sys.path.insert(0, python_src)


def start():
    """Start the FastAPI/uvicorn server in a daemon thread."""

    def _run():
        import uvicorn
        from app import app

        host = os.environ.get("HOST", "127.0.0.1")
        port = int(os.environ.get("PORT", "8000"))

        uvicorn.run(app, host=host, port=port, log_level="info")

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
