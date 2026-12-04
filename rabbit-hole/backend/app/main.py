import os

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import story, export, images

# Load environment variables from .env file (if present) before anything else.
load_dotenv()

app = FastAPI(title="Rabbit Hole API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(story.router, prefix="/story", tags=["story"])
app.include_router(export.router, prefix="/export", tags=["export"])
app.include_router(images.router, prefix="/images", tags=["images"])


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}
