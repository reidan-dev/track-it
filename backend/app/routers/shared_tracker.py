import secrets
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User, UserSettings
from app.models.person import Person
from app.models.shared_tracker import SharedTrackerRow, SharedTrackerEntry
from app.schemas.shared_tracker import (
    SharedTrackerRowCreate, SharedTrackerRowUpdate, SharedTrackerEntryUpdate,
    SharedTrackerRowOut, SharedTrackerEntryOut, ShareLinkOut,
)
from app.scheduler import send_telegram, _fmt
from app.routers.shared_tracker_propagation import propagate_paid, reverse_paid, sync_paid

router = APIRouter(prefix="/shared-tracker", tags=["shared-tracker"])
public_router = APIRouter(prefix="/public/shared-tracker", tags=["shared-tracker"])


def _resolve_holders(people_map: dict[int, Person], ids: list[int]) -> list[dict]:
    """allowed_holders ids resolved to display names from a pre-loaded map."""
    if not ids:
        return []
    return [{"id": pid, "name": people_map[pid].nickname or people_map[pid].name} for pid in ids if pid in people_map]


def _month_view(db: Session, user_id: int, month: int, year: int) -> list[SharedTrackerRowOut]:
    """Rows for this month, batch-loaded in ~3 queries instead of 3N.
    Auto-creates entries (carrying amount/held_by/period/split from the most
    recent prior month, state reset to unpaid) in one bulk commit."""
    rows = db.query(SharedTrackerRow).filter(SharedTrackerRow.user_id == user_id).order_by(SharedTrackerRow.id).all()
    if not rows:
        return []

    row_ids = [r.id for r in rows]
    # Batch-load people once for all rows
    all_holder_ids = {pid for r in rows for pid in (r.allowed_holders or [])}
    people_map = (
        {p.id: p for p in db.query(Person).filter(Person.id.in_(all_holder_ids), Person.user_id == user_id).all()}
        if all_holder_ids else {}
    )

    # Batch-load current month's entries
    existing_entries = db.query(SharedTrackerEntry).filter(
        SharedTrackerEntry.row_id.in_(row_ids),
        SharedTrackerEntry.month == month,
        SharedTrackerEntry.year == year,
    ).all()
    entry_by_row = {e.row_id: e for e in existing_entries}

    missing_row_ids = [rid for rid in row_ids if rid not in entry_by_row]
    if missing_row_ids:
        # Batch-load most recent prior entry for all missing rows in 1 query
        prior_rows = db.query(SharedTrackerEntry).filter(
            SharedTrackerEntry.row_id.in_(missing_row_ids),
            or_(
                SharedTrackerEntry.year < year,
                and_(SharedTrackerEntry.year == year, SharedTrackerEntry.month < month),
            ),
        ).order_by(SharedTrackerEntry.year.desc(), SharedTrackerEntry.month.desc()).all()
        latest_prior: dict[int, SharedTrackerEntry] = {}
        for pe in prior_rows:
            if pe.row_id not in latest_prior:
                latest_prior[pe.row_id] = pe

        new_entries = []
        for rid in missing_row_ids:
            prev = latest_prior.get(rid)
            entry = SharedTrackerEntry(
                row_id=rid, month=month, year=year,
                amount=prev.amount if prev else None,
                held_by=prev.held_by if prev else None,
                period=prev.period if prev else None,
                participants=(prev.participants or []) if prev else [],
                participant_amounts=(prev.participant_amounts or {}) if prev else {},
                state="unpaid",
            )
            db.add(entry)
            new_entries.append(entry)
        try:
            db.commit()
            for entry in new_entries:
                entry_by_row[entry.row_id] = entry
        except IntegrityError:
            # Concurrent request inserted one or more of these entries simultaneously
            db.rollback()
            refetched = db.query(SharedTrackerEntry).filter(
                SharedTrackerEntry.row_id.in_(row_ids),
                SharedTrackerEntry.month == month,
                SharedTrackerEntry.year == year,
            ).all()
            entry_by_row = {e.row_id: e for e in refetched}

    out = []
    for row in rows:
        entry = entry_by_row.get(row.id)
        if not entry:
            continue
        allowed = row.allowed_holders or []
        out.append(SharedTrackerRowOut(
            id=row.id, label=row.label, allowed_holders=allowed,
            holders=_resolve_holders(people_map, allowed), entry=entry,
            row_type=row.row_type, due_day=row.due_day, total_terms=row.total_terms,
            linked_master_id=row.linked_master_id,
        ))
    return out


def _user_by_token(token: str, db: Session) -> User:
    user = db.query(User).filter(User.share_token == token).first()
    if not user:
        raise HTTPException(status_code=404, detail="Shared tracker not found")
    return user


def _build_viewer_notification(db: Session, user: User, row: SharedTrackerRow, entry: SharedTrackerEntry, before: dict, fields: dict):
    settings = db.query(UserSettings).filter(UserSettings.user_id == user.id).first()
    if not (settings and settings.telegram_enabled and settings.telegram_bot_token and settings.telegram_chat_id):
        return None
    changes = []
    if "amount" in fields:
        changes.append(f"Amount: {_fmt(before.get('amount'), user.currency)} → {_fmt(entry.amount, user.currency)}")
    if "state" in fields and entry.state:
        changes.append(f"Marked {entry.state.capitalize()}")
    if "notes" in fields:
        changes.append("Notes updated")
    if "held_by" in fields:
        ids = row.allowed_holders or []
        people_map = {p.id: p for p in db.query(Person).filter(Person.id.in_(ids), Person.user_id == user.id).all()} if ids else {}
        holders = {h["id"]: h["name"] for h in _resolve_holders(people_map, ids)}
        changes.append(f"Held by: {holders.get(entry.held_by, '— none —')}")
    if not changes:
        return None
    text = f"\U0001f4dd Viewer updated ‘{row.label}’\n" + "\n".join(changes)
    return (settings.telegram_bot_token, settings.telegram_chat_id, text)


def _update_entry(entry_id: int, data: SharedTrackerEntryUpdate, user_id: int, db: Session, allow_split: bool = True) -> SharedTrackerEntry:
    entry = (
        db.query(SharedTrackerEntry)
        .join(SharedTrackerRow)
        .filter(SharedTrackerEntry.id == entry_id, SharedTrackerRow.user_id == user_id)
        .with_for_update()
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Entry not found")
    row = db.query(SharedTrackerRow).filter(SharedTrackerRow.id == entry.row_id).with_for_update().first()
    fields = data.model_dump(exclude_unset=True)
    if fields.get("state") is None and "state" in fields:
        fields.pop("state", None)
    if not allow_split:
        fields.pop("participants", None)
        fields.pop("participant_amounts", None)
    if fields.get("held_by") is not None:
        if fields["held_by"] not in (row.allowed_holders or []):
            raise HTTPException(status_code=400, detail="held_by must be one of the row's allowed holders")
    if fields.get("participants") is not None:
        valid_ids = {0} | {p.id for p in db.query(Person).filter(Person.user_id == user_id).all()}
        if not set(fields["participants"]).issubset(valid_ids):
            raise HTTPException(status_code=400, detail="participants must be people on this account (or 0 for Me)")
    for field, value in fields.items():
        setattr(entry, field, value)
    should_link = entry.state == "paid" or (row.row_type == "income" and entry.held_by is not None)
    try:
        if should_link and entry.linked_record_id is None:
            propagate_paid(db, user_id, row, entry)
        elif not should_link and entry.linked_record_id is not None:
            reverse_paid(db, row, entry)
        elif entry.linked_record_id is not None and fields.keys() & {"amount", "held_by", "period", "participants", "participant_amounts"}:
            sync_paid(db, entry)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(entry)
    return entry


# --- Editor (authenticated) ---

@router.get("", response_model=list[SharedTrackerRowOut])
def list_month(
    month: int,
    year: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _month_view(db, current_user.id, month, year)


@router.post("/rows", status_code=201)
def add_row(
    data: SharedTrackerRowCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = SharedTrackerRow(
        user_id=current_user.id, label=data.label, allowed_holders=data.allowed_holders,
        row_type=data.row_type, due_day=data.due_day, total_terms=data.total_terms,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id, "label": row.label, "allowed_holders": row.allowed_holders or [],
        "row_type": row.row_type, "due_day": row.due_day, "total_terms": row.total_terms,
    }


@router.put("/rows/{row_id}")
def update_row(
    row_id: int,
    data: SharedTrackerRowUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(SharedTrackerRow).filter(SharedTrackerRow.id == row_id, SharedTrackerRow.user_id == current_user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Row not found")
    fields = data.model_dump(exclude_unset=True)
    if "row_type" in fields and fields["row_type"] != row.row_type:
        has_history = row.linked_master_id is not None or db.query(SharedTrackerEntry).filter(
            SharedTrackerEntry.row_id == row.id, SharedTrackerEntry.linked_record_id.isnot(None),
        ).first() is not None
        if has_history:
            raise HTTPException(status_code=400, detail="Can't change type after this row has paid history")
    for field, value in fields.items():
        setattr(row, field, value)
    db.commit()
    return {
        "id": row.id, "label": row.label, "allowed_holders": row.allowed_holders or [],
        "row_type": row.row_type, "due_day": row.due_day, "total_terms": row.total_terms,
    }


@router.delete("/rows/{row_id}", status_code=204)
def delete_row(
    row_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(SharedTrackerRow).filter(SharedTrackerRow.id == row_id, SharedTrackerRow.user_id == current_user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Row not found")
    # Reverse any propagated records before deleting the row so nothing is orphaned
    for entry in list(row.entries):
        if entry.linked_record_id is not None:
            reverse_paid(db, row, entry)
    db.delete(row)
    db.commit()


@router.patch("/entries/{entry_id}", response_model=SharedTrackerEntryOut)
def update_entry(
    entry_id: int,
    data: SharedTrackerEntryUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _update_entry(entry_id, data, current_user.id, db)


@router.get("/share-link", response_model=ShareLinkOut)
def get_share_link(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.share_token:
        current_user.share_token = secrets.token_urlsafe(9)
        db.commit()
    return {"token": current_user.share_token}


# --- Viewer (public, no auth) ---

@public_router.get("/{token}", response_model=list[SharedTrackerRowOut])
def public_list_month(
    token: str,
    month: int,
    year: int,
    db: Session = Depends(get_db),
):
    user = _user_by_token(token, db)
    return _month_view(db, user.id, month, year)


@public_router.patch("/{token}/entries/{entry_id}", response_model=SharedTrackerEntryOut)
def public_update_entry(
    token: str,
    entry_id: int,
    data: SharedTrackerEntryUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    user = _user_by_token(token, db)
    fields = data.model_dump(exclude_unset=True)
    before_entry = db.query(SharedTrackerEntry).filter(SharedTrackerEntry.id == entry_id).first()
    before = {"amount": before_entry.amount} if before_entry else {}
    entry = _update_entry(entry_id, data, user.id, db, allow_split=False)
    row = db.query(SharedTrackerRow).filter(SharedTrackerRow.id == entry.row_id).first()
    notif = _build_viewer_notification(db, user, row, entry, before, fields)
    if notif:
        background_tasks.add_task(send_telegram, notif[0], notif[1], notif[2])
    return entry
