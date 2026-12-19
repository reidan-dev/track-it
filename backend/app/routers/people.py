from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, selectinload
from decimal import Decimal
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User
from app.models.person import Person
from app.models.loan import Loan
from app.models.bill import Bill, BillParticipantSettlement
from app.models.installment import Installment, InstallmentParticipantSettlement
from app.models.expense import Expense, ExpenseParticipantSettlement
from app.models.income import Income, IncomeParticipantSettlement
from app.models.deduction import Deduction
from app.models.shared_tracker import SharedTrackerRow, SharedTrackerEntry
from app.schemas.person import PersonCreate, PersonUpdate, PersonOut, PersonSummaryOut

router = APIRouter(prefix="/people", tags=["people"])


def _strip_person_from_json(rows, person_id: int, field: str = "participants", amounts_field: str = "participant_amounts"):
    pid_str = str(person_id)
    for r in rows:
        parts = getattr(r, field, None)
        if parts and person_id in parts:
            setattr(r, field, [p for p in parts if p != person_id])
        if amounts_field:
            amts = getattr(r, amounts_field, None)
            if amts and pid_str in amts:
                updated = dict(amts)
                updated.pop(pid_str, None)
                setattr(r, amounts_field, updated)


@router.get("", response_model=list[PersonOut])
def list_people(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(Person).filter(Person.user_id == current_user.id).all()


@router.post("", response_model=PersonOut, status_code=201)
def create_person(
    data: PersonCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    person = Person(user_id=current_user.id, **data.model_dump())
    db.add(person)
    db.commit()
    db.refresh(person)
    return person


@router.put("/{person_id}", response_model=PersonOut)
def update_person(
    person_id: int,
    data: PersonUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    person = db.query(Person).filter(Person.id == person_id, Person.user_id == current_user.id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(person, field, value)
    db.commit()
    db.refresh(person)
    return person


@router.delete("/{person_id}", status_code=204)
def delete_person(
    person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    person = db.query(Person).filter(Person.id == person_id, Person.user_id == current_user.id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")
    if db.query(Loan).filter(Loan.user_id == current_user.id, Loan.person_id == person_id).first():
        raise HTTPException(status_code=400, detail="This person has a loan on record — settle or delete it first")

    # Clear direct FK / reference columns
    db.query(Bill).filter(Bill.user_id == current_user.id, Bill.payable_to == person_id).update({"payable_to": None})
    db.query(Installment).filter(Installment.user_id == current_user.id, Installment.payable_to == person_id).update({"payable_to": None})
    db.query(Expense).filter(Expense.user_id == current_user.id, Expense.paid_by == person_id).update({"paid_by": None})
    db.query(Expense).filter(Expense.user_id == current_user.id, Expense.payable_to == person_id).update({"payable_to": None})
    db.query(Income).filter(Income.user_id == current_user.id, Income.payable_from == person_id).update({"payable_from": None})
    db.query(Income).filter(Income.user_id == current_user.id, Income.earned_by == person_id).update({"earned_by": None})
    db.query(Deduction).filter(Deduction.user_id == current_user.id, Deduction.person_id == person_id).update({"person_id": None})

    # Clear shared tracker references
    st_rows = db.query(SharedTrackerRow).filter(SharedTrackerRow.user_id == current_user.id).all()
    st_row_ids = [r.id for r in st_rows]
    _strip_person_from_json(st_rows, person_id, field="allowed_holders", amounts_field=None)
    if st_row_ids:
        db.query(SharedTrackerEntry).filter(
            SharedTrackerEntry.held_by == person_id,
            SharedTrackerEntry.row_id.in_(st_row_ids),
        ).update({"held_by": None}, synchronize_session=False)
        st_entries = db.query(SharedTrackerEntry).filter(SharedTrackerEntry.row_id.in_(st_row_ids)).all()
        _strip_person_from_json(st_entries, person_id)

    # Strip person_id from JSON participants & participant_amounts so splits recalculate cleanly
    bills = db.query(Bill).filter(Bill.user_id == current_user.id).all()
    _strip_person_from_json(bills, person_id)
    insts = db.query(Installment).filter(Installment.user_id == current_user.id).all()
    _strip_person_from_json(insts, person_id)
    exps = db.query(Expense).filter(Expense.user_id == current_user.id).all()
    _strip_person_from_json(exps, person_id)
    incs = db.query(Income).filter(Income.user_id == current_user.id).all()
    _strip_person_from_json(incs, person_id)

    # Clean up settlement rows referencing this person
    if bills:
        db.query(BillParticipantSettlement).filter(
            BillParticipantSettlement.person_id == person_id,
            BillParticipantSettlement.bill_id.in_([b.id for b in bills]),
        ).delete(synchronize_session=False)
    if insts:
        db.query(InstallmentParticipantSettlement).filter(
            InstallmentParticipantSettlement.person_id == person_id,
            InstallmentParticipantSettlement.installment_id.in_([i.id for i in insts]),
        ).delete(synchronize_session=False)
    if exps:
        db.query(ExpenseParticipantSettlement).filter(
            ExpenseParticipantSettlement.person_id == person_id,
            ExpenseParticipantSettlement.expense_id.in_([e.id for e in exps]),
        ).delete(synchronize_session=False)
    if incs:
        db.query(IncomeParticipantSettlement).filter(
            IncomeParticipantSettlement.person_id == person_id,
            IncomeParticipantSettlement.income_id.in_([i.id for i in incs]),
        ).delete(synchronize_session=False)

    db.delete(person)
    db.commit()


@router.get("/{person_id}/summary", response_model=PersonSummaryOut)
def person_summary(
    person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    person = db.query(Person).filter(Person.id == person_id, Person.user_id == current_user.id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")
    loans = (
        db.query(Loan)
        .options(selectinload(Loan.payments))
        .filter(Loan.person_id == person_id, Loan.user_id == current_user.id, Loan.status == "active")
        .all()
    )
    net_balance = Decimal(0)
    active_count = len(loans)
    for loan in loans:
        total_paid = sum((p.amount for p in loan.payments), Decimal(0))
        remaining = max(Decimal(0), loan.principal - total_paid)
        if loan.direction == "lent":
            net_balance += remaining
        else:
            net_balance -= remaining
    return PersonSummaryOut(
        **PersonOut.model_validate(person).model_dump(),
        net_balance=net_balance,
        active_loan_count=active_count,
    )
