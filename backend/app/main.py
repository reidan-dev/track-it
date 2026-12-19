from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from app.config import settings
from app.routers import (
    auth, expenses, installments, bills, loans, income, people, dashboard,
    calendar, settings as settings_router, export, payment_methods, telegram,
    deductions, saved_marks, shared_tracker, expense_templates, search,
)
from app.scheduler import start_scheduler, stop_scheduler


@asynccontextmanager
async def lifespan(app: FastAPI):
    start_scheduler()
    try:
        yield
    finally:
        stop_scheduler()


app = FastAPI(title="track.it API", version="1.0.0", lifespan=lifespan)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(expenses.router)
app.include_router(installments.router)
app.include_router(bills.router)
app.include_router(loans.router)
app.include_router(income.router)
app.include_router(people.router)
app.include_router(dashboard.router)
app.include_router(calendar.router)
app.include_router(settings_router.router)
app.include_router(export.router)
app.include_router(payment_methods.router)
app.include_router(telegram.router)
app.include_router(deductions.router)
app.include_router(saved_marks.router)
app.include_router(shared_tracker.router)
app.include_router(shared_tracker.public_router)
app.include_router(expense_templates.router)
app.include_router(search.router)


@app.get("/health")
def health():
    return {"status": "ok"}
