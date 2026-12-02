import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from .config import load_settings
from .extraction import ImportErrorResponse, extract
from .temp_storage import OrphanSweepResult, TemporaryStorage, sweep_orphans
from .upload import receive_upload


def create_app() -> FastAPI:
    settings = load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        try:
            app.state.orphan_sweep = await run_in_threadpool(sweep_orphans, settings)
        except Exception:
            app.state.orphan_sweep = OrphanSweepResult("failed")
            logging.getLogger("careerpilot.cleanup").warning(
                "Temporary-file orphan sweep failed; it will be retried at a later startup."
            )
        yield

    app = FastAPI(lifespan=lifespan)
    app.state.settings = settings

    @app.middleware("http")
    async def sanitized_errors(request: Request, call_next):
        try:
            return await call_next(request)
        except Exception:
            return JSONResponse(
                status_code=500, content={"detail": "Internal server error."}
            )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:8000", "http://127.0.0.1:8000"],
        allow_methods=["POST"],
        allow_headers=["Content-Type"],
    )

    @app.get("/health")
    async def health():
        return {"status": "ok"}

    @app.exception_handler(ImportErrorResponse)
    async def import_error(request: Request, error: ImportErrorResponse):
        return JSONResponse(
            status_code=error.status,
            content={"error": {"code": error.code, "message": error.message}},
        )

    def process(data: bytes, kind: str) -> dict[str, str]:
        storage = TemporaryStorage(settings)
        name = storage.save(data)
        try:
            return extract(storage.read(name), kind)
        finally:
            storage.delete(name)

    @app.post("/api/imports")
    async def import_document(request: Request):
        data, kind = await receive_upload(request)
        return await run_in_threadpool(process, data, kind)

    return app


app = create_app()
