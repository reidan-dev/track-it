from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User
from app.models.expense import Expense
from app.models.bill import Bill
from app.models.installment import Installment
from app.models.loan import Loan
from app.models.income import Income
from app.models.person import Person
from app.models.shared_tracker import SharedTrackerRow

router = APIRouter(prefix="/search", tags=["search"])


@router.get("")
def global_search(
    q: str = Query(..., min_length=1, max_length=100),
    limit: int = Query(default=6, ge=1, le=20),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Cross-module search for the ⌘K command palette."""
    term = q.strip()
    if not term:
        return {"results": []}
    like = f"%{term}%"
    results = []

    expenses = (
        db.query(Expense)
        .filter(
            Expense.user_id == current_user.id,
            or_(
                Expense.name.ilike(like),
                Expense.note.ilike(like),
                Expense.category.ilike(like),
                Expense.payment_method.ilike(like),
            ),
        )
        .order_by(Expense.date.desc())
        .limit(limit)
        .all()
    )
    for e in expenses:
        results.append({
            "type": "expense",
            "id": e.id,
            "title": e.name or e.note or e.category,
            "subtitle": f"{e.category} · {e.date.isoformat()}",
            "amount": float(e.amount),
            "route": "/expenses",
            "month": e.month,
            "year": e.year,
        })

    bills = (
        db.query(Bill)
        .filter(
            Bill.user_id == current_user.id,
            or_(Bill.name.ilike(like), Bill.category.ilike(like), Bill.notes.ilike(like)),
        )
        .limit(limit)
        .all()
    )
    for b in bills:
        results.append({
            "type": "bill",
            "id": b.id,
            "title": b.name,
            "subtitle": f"{b.category} · due {b.due_day}",
            "amount": float(b.amount) if b.amount is not None else None,
            "route": "/bills",
        })

    installments = (
        db.query(Installment)
        .filter(
            Installment.user_id == current_user.id,
            or_(Installment.name.ilike(like), Installment.notes.ilike(like)),
        )
        .limit(limit)
        .all()
    )
    for i in installments:
        results.append({
            "type": "installment",
            "id": i.id,
            "title": i.name,
            "subtitle": f"{i.terms_paid}/{i.total_terms} paid · {i.status}",
            "amount": float(i.installment_amount),
            "route": "/installments",
        })

    incomes = (
        db.query(Income)
        .filter(
            Income.user_id == current_user.id,
            or_(Income.source.ilike(like), Income.type.ilike(like)),
        )
        .order_by(Income.date.desc())
        .limit(limit)
        .all()
    )
    for inc in incomes:
        results.append({
            "type": "income",
            "id": inc.id,
            "title": inc.source,
            "subtitle": f"{inc.type}{' · Recurring' if inc.is_recurring else f' · {inc.date.isoformat()}'}",
            "amount": float(inc.amount),
            "route": "/income",
            "month": None if inc.is_recurring else inc.month,
            "year": None if inc.is_recurring else inc.year,
        })

    people = (
        db.query(Person)
        .filter(
            Person.user_id == current_user.id,
            or_(Person.name.ilike(like), Person.nickname.ilike(like), Person.notes.ilike(like)),
        )
        .limit(limit)
        .all()
    )
    people_ids = [p.id for p in people]
    for p in people:
        results.append({
            "type": "person",
            "id": p.id,
            "title": p.nickname or p.name,
            "subtitle": p.name if p.nickname else (p.relationship_type or "Contact"),
            "amount": None,
            "route": "/settings?tab=people",
        })

    loan_q = db.query(Loan).filter(Loan.user_id == current_user.id)
    if people_ids:
        loan_q = loan_q.filter(or_(Loan.notes.ilike(like), Loan.person_id.in_(people_ids)))
    else:
        loan_q = loan_q.filter(Loan.notes.ilike(like))
    loans = loan_q.limit(limit).all()
    if loans:
        pmap = {
            p.id: (p.nickname or p.name)
            for p in db.query(Person).filter(
                Person.user_id == current_user.id,
                Person.id.in_([l.person_id for l in loans]),
            ).all()
        }
        for l in loans:
            results.append({
                "type": "loan",
                "id": l.id,
                "title": f"{l.direction.capitalize()} · {pmap.get(l.person_id, 'Loan')}",
                "subtitle": f"{l.status}{f' · {l.notes}' if l.notes else ''}",
                "amount": float(l.principal),
                "route": "/loans",
            })

    shared_rows = (
        db.query(SharedTrackerRow)
        .filter(SharedTrackerRow.user_id == current_user.id, SharedTrackerRow.label.ilike(like))
        .limit(limit)
        .all()
    )
    for r in shared_rows:
        results.append({
            "type": "shared",
            "id": r.id,
            "title": r.label,
            "subtitle": f"Shared Tracker{f' · {r.row_type}' if r.row_type else ''}",
            "amount": None,
            "route": "/shared-tracker",
        })

    return {"results": results}
