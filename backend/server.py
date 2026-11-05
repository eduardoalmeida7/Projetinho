import asyncio
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, APIRouter
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
from lib.db import client, ensure_indexes  # noqa: E402
from seed import seed_users  # noqa: E402
from routers import auth_users, orders, dispatch, comms, reports, system  # noqa: E402


async def _startup():
    await ensure_indexes()
    await seed_users()


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(_startup())
    yield
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan, title="PuxaFila — Esfiharia Aladim")

api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "PuxaFila API", "empresa": "Esfiharia Aladim"}


for r in (auth_users, orders, dispatch, comms, reports, system):
    api_router.include_router(r.router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Include the router in the main app (must stay last)
app.include_router(api_router)
