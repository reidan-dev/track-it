from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Optional
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User
from app.models.saved_mark import SavedMark
from app.models.bill import Bill
from app.models.installment import Installment
from app.models.expense import Expense
from app.schemas.saved_mark import SavedMarkOut

router = APIRouter(prefix="/saved-marks", tags=["saved-marks"])

ITEM_MODELS = {"bill": Bill, "installment": Installment, "expense": Expense}


def _owned_item(db, user, item_type, item_id):
    model = ITEM_MODELS.get(item_type)
    if not model:
        raise HTTPException(status_code=400, detail="item_type must be bill, installment or expense")
    item = db.query(model).filter(model.id == item_id, model.user_id == user.id).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"{item_type.capitalize()} not found")
    return item


@router.get("", response_model=list[SavedMarkOut])
def list_saved_marks(
    month: int,
    year: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(SavedMark).filter(
        SavedMark.user_id == current_user.id,
        SavedMark.month == month,
        SavedMark.year == year,
    ).all()


@router.post("/{item_type}/{item_id}/{month}/{year}", response_model=SavedMarkOut, status_code=201)
def mark_saved(
    item_type: str,
    item_id: int,
    month: int,
    year: int,
    period: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _owned_item(db, current_user, item_type, item_id)
    q = db.query(SavedMark).filter(
        SavedMark.user_id == current_user.id, SavedMark.item_type == item_type,
        SavedMark.item_id == item_id, SavedMark.month == month, SavedMark.year == year,
    )
    q = q.filter(SavedMark.period == period) if period is not None else q.filter(SavedMark.period.is_(None))
    existing = q.first()
    if existing:
        return existing
    mark = SavedMark(user_id=current_user.id, item_type=item_type, item_id=item_id,
                      month=month, year=year, period=period)
    db.add(mark)
    db.commit()
    db.refresh(mark)
    return mark


@router.delete("/{item_type}/{item_id}/{month}/{year}", status_code=204)
def unmark_saved(
    item_type: str,
    item_id: int,
    month: int,
    year: int,
    period: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _owned_item(db, current_user, item_type, item_id)
    q = db.query(SavedMark).filter(
        SavedMark.user_id == current_user.id, SavedMark.item_type == item_type,
        SavedMark.item_id == item_id, SavedMark.month == month, SavedMark.year == year,
    )
    q = q.filter(SavedMark.period == period) if period is not None else q.filter(SavedMark.period.is_(None))
    mark = q.first()
    if mark:
        db.delete(mark)
        db.commit()
