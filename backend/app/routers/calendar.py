from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import date
from calendar import monthrange
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User
from app.models.installment import Installment, InstallmentPayment
from app.models.bill import Bill, BillPayment
from app.models.loan import Loan
from app.models.expense import Expense
from app.finance import (
    ME_ID, active_bills, active_installments, deductions_map, item_deductions,
    effective_shares, effective_total, resolved_incomes,
)

router = APIRouter(prefix="/calendar", tags=["calendar"])


def _owed_to_me(amount, participants, participant_amounts, item_deds=None):
    """(amount others owe me, is_split) for a shared entry."""
    parts = participants or []
    non_me = [p for p in parts if p != ME_ID]
    shares = effective_shares(amount, parts, participant_amounts, item_deds or [])
    owed = sum(shares.get(pid, 0.0) for pid in non_me)
    return round(owed, 2), len(non_me) > 0


@router.get("/events")
def get_calendar_events(
    month: int,
    year: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    events = []
    dim = monthrange(year, month)[1]
    month_end = date(year, month, dim)
    deds = deductions_map(db, current_user, month, year)

    bills = active_bills(db, current_user, month, year)
    bill_payments = (
        db.query(BillPayment).filter(
            BillPayment.month == month, BillPayment.year == year,
            BillPayment.bill_id.in_([b.id for b in bills]),
        ).all()
        if bills else []
    )
    bp_map = {(bp.bill_id, bp.period): bp for bp in bill_payments}

    for bill in bills:
        periods = (1, 2) if bill.frequency == "biweekly" else (None,)
        base_day = min(max(int(bill.due_day or 1), 1), dim)
        for prd in periods:
            bp = bp_map.get((bill.id, prd))
            if bp is None and prd is None:
                bp = next((p for p in bill_payments if p.bill_id == bill.id), None)
            raw_amt = bill.amount if bill.amount is not None else (bp.amount_paid if bp and bp.amount_paid is not None else 0)
            b_deds = deds.get(("bill", bill.id, prd), []) if prd is not None else item_deductions(deds, "bill", bill.id)
            amt = effective_total(raw_amt, b_deds)
            owed, split = _owed_to_me(raw_amt, bill.participants, bill.participant_amounts, b_deds)
            day = base_day
            if prd == 2 and day <= 15:
                day = min(day + 15, dim)
            events.append({
                "type": "bill",
                "id": bill.id,
                "name": bill.name,
                "amount": round(amt, 2),
                "date": date(year, month, day).isoformat(),
                "paid": bp is not None,
                "owed_to_me": owed,
                "split": split,
            })

    installments = active_installments(db, current_user, month, year)
    inst_payments = (
        db.query(InstallmentPayment).filter(
            InstallmentPayment.month == month, InstallmentPayment.year == year,
            InstallmentPayment.installment_id.in_([i.id for i in installments]),
        ).all()
        if installments else []
    )

    def _inst_paid(iid, prd):
        return any(ip.installment_id == iid and (prd is None or ip.period == prd) for ip in inst_payments)

    for inst in installments:
        days = [min(int(p.strip()), dim) for p in str(inst.due_day or "").split(",") if p.strip().isdigit()]
        if not days:
            days = [1]
        for idx, d in enumerate(days):
            prd = (idx + 1) if inst.frequency == "biweekly" else None
            i_deds = deds.get(("installment", inst.id, prd), []) if prd is not None else item_deductions(deds, "installment", inst.id)
            amt = effective_total(inst.installment_amount, i_deds)
            owed, split = _owed_to_me(inst.installment_amount, inst.participants, inst.participant_amounts, i_deds)
            events.append({
                "type": "installment",
                "id": inst.id,
                "name": inst.name,
                "amount": round(amt, 2),
                "date": date(year, month, max(d, 1)).isoformat(),
                "paid": _inst_paid(inst.id, prd),
                "owed_to_me": owed,
                "split": split,
            })

    active_loans = db.query(Loan).filter(
        Loan.user_id == current_user.id,
        Loan.status == "active",
        Loan.total_terms != None,  # noqa: E711
        Loan.start_date <= month_end,
    ).all()
    for loan in active_loans:
        amt = float(loan.principal / loan.total_terms) if loan.total_terms else 0
        day = min(loan.start_date.day, dim) if loan.start_date else 1
        events.append({
            "type": "loan",
            "id": loan.id,
            "direction": loan.direction,
            "amount": round(amt, 2),
            "date": date(year, month, day).isoformat(),
            "paid": False,
            "owed_to_me": round(amt, 2) if loan.direction == "lent" else 0,
            "split": False,
        })

    expenses = db.query(Expense).filter(
        Expense.user_id == current_user.id,
        Expense.month == month,
        Expense.year == year,
    ).all()
    for exp in expenses:
        e_deds = item_deductions(deds, "expense", exp.id)
        amt = effective_total(exp.amount, e_deds)
        owed, split = _owed_to_me(exp.amount, exp.participants, exp.participant_amounts, e_deds)
        events.append({
            "type": "expense",
            "id": exp.id,
            "name": exp.name or exp.note or exp.category,
            "amount": round(amt, 2),
            "date": exp.date.isoformat(),
            "paid": bool(exp.is_paid),
            "owed_to_me": owed,
            "split": split,
        })

    incomes = resolved_incomes(db, current_user, month, year, include_pending=True)
    for inc in incomes:
        inc_deds = item_deductions(deds, "income", inc.id)
        amt = effective_total(inc.amount, inc_deds)
        pending = getattr(inc, "pending", False)
        inc_date = getattr(inc, "date", None)
        if inc_date and inc_date.year == year and inc_date.month == month:
            day = inc_date.day
        else:
            day = 1 if (inc.period or 1) == 1 else 16
        events.append({
            "type": "income",
            "id": inc.id,
            "name": inc.source,
            "amount": round(amt, 2),
            "date": date(year, month, min(day, dim)).isoformat(),
            "paid": not pending,
            "owed_to_me": 0,
            "split": False,
        })

    return {"month": month, "year": year, "events": events}
