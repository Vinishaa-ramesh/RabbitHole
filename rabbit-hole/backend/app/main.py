import os
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import story, export, images
# Load environment variables from .env file (if present) before anything else.
load_dotenv()

DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://rabbit-hole-fawn-zeta.vercel.app",
]


def _allowed_origins() -> list[str]:
    """Defaults plus any comma-separated origins in CORS_ALLOWED_ORIGINS."""
    extra = os.environ.get("CORS_ALLOWED_ORIGINS", "")
    origins = [o.strip().rstrip("/") for o in extra.split(",") if o.strip()]
    return list(dict.fromkeys([*DEFAULT_ALLOWED_ORIGINS, *origins]))


app = FastAPI(title="Rabbit Hole API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    # Vercel preview deployments of this project.
    allow_origin_regex=r"https://rabbit-hole-[a-z0-9-]+\.vercel\.app",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(story.router, prefix="/story", tags=["story"])
app.include_router(export.router, prefix="/export", tags=["export"])
app.include_router(images.router, prefix="/images", tags=["images"])
@app.get("/")
async def root() -> dict:
    return {"service": "rabbit-hole-api", "status": "ok"}


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}
