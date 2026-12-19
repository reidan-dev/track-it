from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, selectinload
from typing import Optional
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User
from app.models.installment import Installment, InstallmentPayment, InstallmentParticipantSettlement
from app.models.deduction import Deduction
from app.models.saved_mark import SavedMark
from app.models.shared_tracker import SharedTrackerRow, SharedTrackerEntry
from app.schemas.installment import InstallmentCreate, InstallmentUpdate, InstallmentOut

router = APIRouter(prefix="/installments", tags=["installments"])


@router.get("", response_model=list[InstallmentOut])
def list_installments(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Installment)
        .options(selectinload(Installment.payments), selectinload(Installment.settlements))
        .filter(Installment.user_id == current_user.id)
        .all()
    )


@router.post("", response_model=InstallmentOut, status_code=201)
def create_installment(
    data: InstallmentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = Installment(user_id=current_user.id, **data.model_dump())
    db.add(inst)
    db.commit()
    db.refresh(inst)
    return inst


@router.put("/{inst_id}", response_model=InstallmentOut)
def update_installment(
    inst_id: int,
    data: InstallmentUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(Installment).filter(Installment.id == inst_id, Installment.user_id == current_user.id).first()
    if not inst:
        raise HTTPException(status_code=404, detail="Installment not found")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(inst, field, value)
    db.commit()
    db.refresh(inst)
    return inst


@router.delete("/{inst_id}", status_code=204)
def delete_installment(
    inst_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(Installment).filter(Installment.id == inst_id, Installment.user_id == current_user.id).first()
    if not inst:
        raise HTTPException(status_code=404, detail="Installment not found")
    db.query(Deduction).filter(Deduction.item_type == "installment", Deduction.item_id == inst_id).delete()
    db.query(SavedMark).filter(SavedMark.item_type == "installment", SavedMark.item_id == inst_id).delete()
    db.query(SharedTrackerRow).filter(
        SharedTrackerRow.user_id == current_user.id,
        SharedTrackerRow.row_type == "installment",
        SharedTrackerRow.linked_master_id == inst_id,
    ).update({"linked_master_id": None})
    payment_ids = [p.id for p in inst.payments]
    if payment_ids:
        db.query(SharedTrackerEntry).filter(
            SharedTrackerEntry.linked_record_type == "installment_payment",
            SharedTrackerEntry.linked_record_id.in_(payment_ids),
        ).update({"linked_record_type": None, "linked_record_id": None}, synchronize_session=False)
    db.delete(inst)
    db.commit()


@router.delete("/{inst_id}/pay/{month}/{year}", response_model=InstallmentOut)
def unpay_installment(
    inst_id: int,
    month: int,
    year: int,
    period: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(Installment).filter(Installment.id == inst_id, Installment.user_id == current_user.id).first()
    if not inst:
        raise HTTPException(status_code=404, detail="Installment not found")
    q = db.query(InstallmentPayment).filter(
        InstallmentPayment.installment_id == inst_id,
        InstallmentPayment.month == month,
        InstallmentPayment.year == year,
    )
    if period is not None:
        q = q.filter(InstallmentPayment.period == period)
    else:
        q = q.filter(InstallmentPayment.period.is_(None))
    payment = q.first()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    db.delete(payment)
    inst.terms_paid = max(0, inst.terms_paid - 1)
    if inst.status == "completed" and inst.terms_paid < inst.total_terms:
        inst.status = "active"
    db.commit()
    db.refresh(inst)
    return inst


@router.post("/{inst_id}/pay/{month}/{year}", response_model=InstallmentOut)
def pay_installment(
    inst_id: int,
    month: int,
    year: int,
    period: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(Installment).filter(Installment.id == inst_id, Installment.user_id == current_user.id).first()
    if not inst:
        raise HTTPException(status_code=404, detail="Installment not found")
    q = db.query(InstallmentPayment).filter(
        InstallmentPayment.installment_id == inst_id,
        InstallmentPayment.month == month,
        InstallmentPayment.year == year,
    )
    if period is not None:
        q = q.filter(InstallmentPayment.period == period)
    else:
        q = q.filter(InstallmentPayment.period.is_(None))
    if q.first():
        raise HTTPException(status_code=400, detail="Already paid for this period")
    sm_q = db.query(SavedMark).filter(
        SavedMark.user_id == current_user.id,
        SavedMark.item_type == "installment",
        SavedMark.item_id == inst_id,
        SavedMark.month == month,
        SavedMark.year == year,
    )
    sm_q = sm_q.filter(SavedMark.period == period) if period is not None else sm_q.filter(SavedMark.period.is_(None))
    sm_q.delete(synchronize_session=False)
    payment = InstallmentPayment(installment_id=inst_id, month=month, year=year, period=period)
    db.add(payment)
    inst.terms_paid = (inst.terms_paid or 0) + 1
    if inst.terms_paid >= inst.total_terms:
        inst.status = "completed"
    db.commit()
    db.refresh(inst)
    return inst


@router.post("/{inst_id}/settle/{person_id}/{month}/{year}", response_model=InstallmentOut)
def settle_installment_participant(
    inst_id: int,
    person_id: int,
    month: int,
    year: int,
    period: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(Installment).filter(Installment.id == inst_id, Installment.user_id == current_user.id).first()
    if not inst:
        raise HTTPException(status_code=404, detail="Installment not found")
    q = db.query(InstallmentParticipantSettlement).filter(
        InstallmentParticipantSettlement.installment_id == inst_id,
        InstallmentParticipantSettlement.person_id == person_id,
        InstallmentParticipantSettlement.month == month,
        InstallmentParticipantSettlement.year == year,
    )
    if period is not None:
        q = q.filter(InstallmentParticipantSettlement.period == period)
    else:
        q = q.filter(InstallmentParticipantSettlement.period.is_(None))
    if not q.first():
        db.add(InstallmentParticipantSettlement(
            installment_id=inst_id, person_id=person_id, month=month, year=year, period=period,
        ))
        db.commit()
    db.refresh(inst)
    return inst


@router.delete("/{inst_id}/settle/{person_id}/{month}/{year}", response_model=InstallmentOut)
def unsettle_installment_participant(
    inst_id: int,
    person_id: int,
    month: int,
    year: int,
    period: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = db.query(Installment).filter(Installment.id == inst_id, Installment.user_id == current_user.id).first()
    if not inst:
        raise HTTPException(status_code=404, detail="Installment not found")
    q = db.query(InstallmentParticipantSettlement).filter(
        InstallmentParticipantSettlement.installment_id == inst_id,
        InstallmentParticipantSettlement.person_id == person_id,
        InstallmentParticipantSettlement.month == month,
        InstallmentParticipantSettlement.year == year,
    )
    if period is not None:
        q = q.filter(InstallmentParticipantSettlement.period == period)
    else:
        q = q.filter(InstallmentParticipantSettlement.period.is_(None))
    row = q.first()
    if row:
        db.delete(row)
        db.commit()
    db.refresh(inst)
    return inst
