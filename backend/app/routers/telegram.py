"""Inbound Telegram webhook.

One bot per user, so the per-user secret in the URL path *is* the user lookup.
The same secret is also set as Telegram's `secret_token`, returned in the
`X-Telegram-Bot-Api-Secret-Token` header — we verify it to reject spoofed posts.
Always returns 200 so Telegram doesn't retry on app-level errors.
"""
import logging

from fastapi import APIRouter, BackgroundTasks, Request

from app.database import SessionLocal
from app.models.user import User, UserSettings
from app.telegram.handlers import process_update

logger = logging.getLogger("trackit.telegram")

router = APIRouter(prefix="/telegram", tags=["telegram"])


def _run_update_in_background(secret: str, header: str | None, update: dict):
    db = SessionLocal()
    try:
        settings = db.query(UserSettings).filter(
            UserSettings.telegram_webhook_secret == secret,
        ).first()
        if not settings:
            return
        if header != secret:
            logger.warning("Telegram webhook secret header mismatch for user %s", settings.user_id)
            return
        if not (settings.telegram_enabled and settings.telegram_bot_token):
            return
        user = db.query(User).filter(User.id == settings.user_id).first()
        if not user:
            return
        process_update(db, settings, user, update)
    except Exception:  # noqa: BLE001
        logger.exception("Telegram webhook processing failed")
    finally:
        db.close()


@router.post("/webhook/{secret}")
async def telegram_webhook(secret: str, request: Request, background_tasks: BackgroundTasks):
    header = request.headers.get("X-Telegram-Bot-Api-Secret-Token")
    try:
        update = await request.json()
    except Exception:  # noqa: BLE001
        return {"ok": True}

    background_tasks.add_task(_run_update_in_background, secret, header, update)
    return {"ok": True}
