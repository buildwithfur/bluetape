from __future__ import annotations

import hmac
import json
import logging
import os
import tempfile
import threading
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx

from .client import ConvexWorkerClient
from .config import Settings
from .extract import ExtractionError, extract_job, persist_source_image


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logger = logging.getLogger("bluetape.recipe-worker")


def process_job(settings: Settings, job_id: str) -> None:
    client = ConvexWorkerClient(settings.convex_site_url, settings.worker_secret)
    try:
        job = client.claim(job_id, settings.worker_id)
        if job is None:
            logger.info("job_not_claimable job_id=%s", job_id)
            return
        logger.info("job_claimed job_id=%s source_type=%s", job.job_id, job.source_type)
        try:
            with tempfile.TemporaryDirectory(prefix="bluetape-recipe-") as directory:
                result = extract_job(settings, client, job, Path(directory))
                payload = result.model_dump(exclude_none=True)
                source_image_url = payload.pop("sourceImageUrl", None)
                if source_image_url:
                    try:
                        payload["sourceImageStorageId"] = persist_source_image(
                            settings, client, job, source_image_url
                        )
                    except (ExtractionError, RuntimeError, httpx.HTTPError) as exc:
                        logger.warning("source_image_rehost_failed job_id=%s detail=%s", job.job_id, exc)
            client.complete(job, payload)
            logger.info("job_ready_for_review job_id=%s", job.job_id)
        except ExtractionError as exc:
            logger.warning("job_failed job_id=%s code=%s detail=%s", job.job_id, exc.code, exc)
            client.fail(job, exc.code, str(exc))
        except Exception as exc:
            logger.exception("job_failed job_id=%s", job.job_id)
            try:
                client.fail(job, "processing_failed", str(exc))
            except Exception:
                logger.exception("job_failure_report_failed job_id=%s", job.job_id)
    finally:
        client.close()


class RecipeWorkerServer(ThreadingHTTPServer):
    def __init__(self, address: tuple[str, int], settings: Settings) -> None:
        super().__init__(address, RecipeWorkerHandler)
        self.settings = settings
        self.active_jobs: set[str] = set()
        self.active_jobs_lock = threading.Lock()

    def start_job(self, job_id: str) -> bool:
        with self.active_jobs_lock:
            if job_id in self.active_jobs:
                return False
            self.active_jobs.add(job_id)

        def run_and_forget() -> None:
            try:
                process_job(self.settings, job_id)
            finally:
                with self.active_jobs_lock:
                    self.active_jobs.discard(job_id)

        threading.Thread(target=run_and_forget, daemon=True, name=f"recipe-{job_id}").start()
        return True


class RecipeWorkerHandler(BaseHTTPRequestHandler):
    server: RecipeWorkerServer

    def log_message(self, format: str, *args: object) -> None:
        logger.info("http %s", format % args)

    def _json(self, status: HTTPStatus, payload: dict[str, object]) -> None:
        encoded = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def _authorized(self) -> bool:
        expected = f"Bearer {self.server.settings.worker_secret}"
        return hmac.compare_digest(self.headers.get("Authorization", ""), expected)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._json(HTTPStatus.OK, {"ok": True})
            return
        self._json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    def do_POST(self) -> None:
        if self.path != "/jobs/recipe":
            self._json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
            return
        if not self._authorized():
            self._json(HTTPStatus.UNAUTHORIZED, {"error": "Unauthorized"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length))
            job_id = payload.get("jobId")
            if not isinstance(job_id, str) or not job_id:
                raise ValueError("jobId is required")
        except (ValueError, json.JSONDecodeError):
            self._json(HTTPStatus.BAD_REQUEST, {"error": "Invalid job payload"})
            return
        accepted = self.server.start_job(job_id)
        self._json(HTTPStatus.ACCEPTED, {"accepted": accepted})


def run() -> None:
    settings = Settings.from_env()
    port = int(os.environ.get("PORT", "8080"))
    server = RecipeWorkerServer(("0.0.0.0", port), settings)
    logger.info("worker_listening worker_id=%s port=%s", settings.worker_id, port)
    server.serve_forever()


if __name__ == "__main__":
    run()
