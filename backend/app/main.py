from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from .config import settings
from .database import init_db
from .routers import audit_log, auth, employees, keys, rooms, transactions

app = FastAPI(title=settings.app_name)
app.add_middleware(ProxyHeadersMiddleware, trusted_hosts="*")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get(f"{settings.api_prefix}/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(auth.router, prefix=f"{settings.api_prefix}/auth")
app.include_router(employees.router, prefix=f"{settings.api_prefix}/employees")
app.include_router(rooms.router, prefix=f"{settings.api_prefix}/rooms")
app.include_router(keys.router, prefix=f"{settings.api_prefix}/keys")
app.include_router(transactions.router, prefix=f"{settings.api_prefix}/transactions")
app.include_router(audit_log.router, prefix=f"{settings.api_prefix}/audit-log")
