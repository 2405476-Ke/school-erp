"""
Main FastAPI application entry point - Development Mode.
Minimal configuration for frontend development testing.
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from sqlalchemy import text

from src.core.config import settings
from src.core.database import engine

# Configure logging
logging.basicConfig(
    level=logging.DEBUG if settings.DEBUG else logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Verify database connectivity at startup and close the pool at shutdown."""
    try:
        async with engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
        logger.info("Database connection verified")
        yield
    finally:
        await engine.dispose()


def create_app() -> FastAPI:
    """Create and configure FastAPI application."""
    if settings.ENVIRONMENT == "production":
        if not settings.BACKEND_CORS_ORIGINS:
            raise RuntimeError("BACKEND_CORS_ORIGINS must be configured in production")
        if not settings.ALLOWED_HOSTS:
            raise RuntimeError("ALLOWED_HOSTS must be configured in production")

    app = FastAPI(
        title=settings.PROJECT_NAME,
        description="Enterprise Resource Planning system for Kenyan Secondary Schools",
        version="1.0.0",
        openapi_url=f"{settings.API_V1_STR}/openapi.json",
        docs_url=f"{settings.API_V1_STR}/docs",
        redoc_url=f"{settings.API_V1_STR}/redoc",
        lifespan=lifespan,
    )

    # CORS Middleware
    app.add_middleware(
        CORSMiddleware,
        allow_origins=(
            [str(origin).rstrip("/") for origin in settings.BACKEND_CORS_ORIGINS]
            or ["http://localhost:5173", "http://localhost:3000"]
        ),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Security: Trusted Host Middleware (only in production)
    if settings.ENVIRONMENT == "production":
        app.add_middleware(
            TrustedHostMiddleware,
            allowed_hosts=settings.ALLOWED_HOSTS,
        )

    # Response compression
    app.add_middleware(GZipMiddleware, minimum_size=1000)

    # Health check endpoint
    @app.get("/health")
    async def health():
        return {"status": "ok"}

    # Root endpoint
    @app.get("/")
    async def root():
        return {
            "message": f"Welcome to {settings.PROJECT_NAME}",
            "version": "1.0.0",
            "api_url": f"{settings.API_V1_STR}/docs",
        }

    # Register routers
    from src.modules.settings.routers import router as settings_router
    from src.modules.dashboard.routers import router as dashboard_router
    from src.modules.users.routers import router as auth_router
    from src.modules.academics.routers.timetable import router as timetable_router
    from src.modules.academics.routers.syllabus import router as syllabus_router
    from src.modules.academics.routers.exam_scheduling import router as exam_scheduling_router
    app.include_router(settings_router, prefix=settings.API_V1_STR)
    app.include_router(dashboard_router, prefix=settings.API_V1_STR)
    app.include_router(auth_router, prefix=settings.API_V1_STR)
    app.include_router(timetable_router, prefix=settings.API_V1_STR)
    app.include_router(syllabus_router, prefix=settings.API_V1_STR)
    app.include_router(exam_scheduling_router, prefix=settings.API_V1_STR)
    # app.include_router(ledger_router, prefix=settings.API_V1_STR)
    # app.include_router(fees_router, prefix=settings.API_V1_STR)
    # app.include_router(reporting_router, prefix=settings.API_V1_STR)
    # app.include_router(periods_router, prefix=settings.API_V1_STR)
    # app.include_router(mpesa_router, prefix=settings.API_V1_STR)

    logger.info(f"FastAPI app created: {settings.PROJECT_NAME}")
    return app


# Create app instance
app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "src.main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.DEBUG,
        log_level="debug" if settings.DEBUG else "info",
    )


