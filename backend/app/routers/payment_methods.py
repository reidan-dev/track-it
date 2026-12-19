from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timedelta
from sqlalchemy import func
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User, UserSettings
from app.models.expense import Expense
from app.models.bill import Bill
from app.models.installment import Installment
from app.models.payment_method import PaymentMethod

router = APIRouter(prefix="/payment-methods", tags=["payment-methods"])


class PaymentMethodCreate(BaseModel):
    name: str
    icon: Optional[str] = None
    color: Optional[str] = None
    is_default: bool = False
    balance: Optional[float] = None


class PaymentMethodUpdate(BaseModel):
    name: Optional[str] = None
    icon: Optional[str] = None
    color: Optional[str] = None
    is_default: Optional[bool] = None
    balance: Optional[float] = None  # setting this re-anchors balance_updated_at


class PaymentMethodOut(BaseModel):
    id: int
    user_id: int
    name: str
    icon: Optional[str] = None
    color: Optional[str] = None
    is_default: bool
    balance: Optional[float] = None            # anchor snapshot as entered
    current_balance: Optional[float] = None    # anchor minus spend since anchor
    spent_since_anchor: Optional[float] = None

    class Config:
        from_attributes = True


def _utc_offset(db: Session, user_id: int) -> int:
    s = db.query(UserSettings.reminder_utc_offset).filter(UserSettings.user_id == user_id).first()
    return (s[0] if s and s[0] is not None else 8)


def _anchor_date(pm: PaymentMethod, offset_hours: int):
    ts = pm.balance_updated_at or datetime.utcnow()
    return (ts + timedelta(hours=offset_hours)).date()


def _with_balance(db: Session, pm: PaymentMethod, offset_hours: int = 8) -> PaymentMethodOut:
    out = PaymentMethodOut.model_validate(pm)
    if pm.balance is None:
        return out
    anchor = _anchor_date(pm, offset_hours)
    spent = db.query(func.sum(Expense.amount)).filter(
        Expense.user_id == pm.user_id,
        Expense.payment_method == pm.name,
        Expense.date >= anchor,
        (Expense.paid_by == None) | (Expense.paid_by == 0),  # noqa: E711
    ).scalar() or 0
    out.spent_since_anchor = round(float(spent), 2)
    out.current_balance = round(float(pm.balance) - float(spent), 2)
    return out


@router.get("", response_model=list[PaymentMethodOut])
def list_payment_methods(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pms = db.query(PaymentMethod).filter(PaymentMethod.user_id == current_user.id).all()
    if not pms:
        return []
    offset_hours = _utc_offset(db, current_user.id)
    anchored = [pm for pm in pms if pm.balance is not None]
    spent_by_name: dict[str, float] = {}
    if anchored:
        anchors = {pm.name: _anchor_date(pm, offset_hours) for pm in anchored}
        min_anchor = min(anchors.values())
        rows = db.query(Expense.payment_method, Expense.date, Expense.amount).filter(
            Expense.user_id == current_user.id,
            Expense.payment_method.in_(list(anchors.keys())),
            Expense.date >= min_anchor,
            (Expense.paid_by == None) | (Expense.paid_by == 0),  # noqa: E711
        ).all()
        for pm_name, exp_date, amount in rows:
            if exp_date >= anchors[pm_name]:
                spent_by_name[pm_name] = spent_by_name.get(pm_name, 0.0) + float(amount or 0)

    out_list = []
    for pm in pms:
        out = PaymentMethodOut.model_validate(pm)
        if pm.balance is not None:
            spent = spent_by_name.get(pm.name, 0.0)
            out.spent_since_anchor = round(spent, 2)
            out.current_balance = round(float(pm.balance) - spent, 2)
        out_list.append(out)
    return out_list


@router.post("", response_model=PaymentMethodOut, status_code=201)
def create_payment_method(
    data: PaymentMethodCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    payload = data.model_dump()
    if payload.get("is_default"):
        db.query(PaymentMethod).filter(PaymentMethod.user_id == current_user.id).update({"is_default": False})
    pm = PaymentMethod(user_id=current_user.id, **payload)
    if pm.balance is not None:
        pm.balance_updated_at = datetime.utcnow()
    db.add(pm)
    db.commit()
    db.refresh(pm)
    return _with_balance(db, pm, _utc_offset(db, current_user.id))


@router.put("/{pm_id}", response_model=PaymentMethodOut)
def update_payment_method(
    pm_id: int,
    data: PaymentMethodUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pm = db.query(PaymentMethod).filter(PaymentMethod.id == pm_id, PaymentMethod.user_id == current_user.id).first()
    if not pm:
        raise HTTPException(status_code=404, detail="Payment method not found")
    update = data.model_dump(exclude_unset=True)
    if update.get("is_default"):
        db.query(PaymentMethod).filter(
            PaymentMethod.user_id == current_user.id, PaymentMethod.id != pm_id
        ).update({"is_default": False})
    if "balance" in update:
        pm.balance_updated_at = datetime.utcnow() if update["balance"] is not None else None
    if "name" in update and update["name"] != pm.name:
        old_name, new_name = pm.name, update["name"]
        db.query(Expense).filter(
            Expense.user_id == current_user.id, Expense.payment_method == old_name,
        ).update({"payment_method": new_name})
        db.query(Bill).filter(
            Bill.user_id == current_user.id, Bill.payment_method == old_name,
        ).update({"payment_method": new_name})
        db.query(Installment).filter(
            Installment.user_id == current_user.id, Installment.payment_method == old_name,
        ).update({"payment_method": new_name})
    for field, value in update.items():
        setattr(pm, field, value)
    db.commit()
    db.refresh(pm)
    return _with_balance(db, pm, _utc_offset(db, current_user.id))


@router.delete("/{pm_id}", status_code=204)
def delete_payment_method(
    pm_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pm = db.query(PaymentMethod).filter(PaymentMethod.id == pm_id, PaymentMethod.user_id == current_user.id).first()
    if not pm:
        raise HTTPException(status_code=404, detail="Payment method not found")
    db.delete(pm)
    db.commit()
