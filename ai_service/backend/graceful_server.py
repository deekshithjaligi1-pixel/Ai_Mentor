import os

from uvicorn import Config
from uvicorn.server import Server

import backend.services.job_tracker as job_tracker
from backend.utils.logging_utils import configure_logging


class GracefulServer(Server):
    async def shutdown(self, sockets=None):
        job_tracker.shutting_down = True
        await super().shutdown(sockets=sockets)


def main():
    configure_logging()
    config = Config(
        "backend.main:app",
        host="127.0.0.1",
        port=int(os.environ.get("AI_SERVICE_PORT", "8000")),
        timeout_graceful_shutdown=30,
    )
    try:
        GracefulServer(config).run()
    except KeyboardInterrupt:
        # Uvicorn re-raises SIGINT after completing the shutdown lifecycle.
        return


if __name__ == "__main__":
    main()
