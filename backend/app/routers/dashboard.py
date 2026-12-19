from calendar import monthrange
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User, UserSettings
from app.models.person import Person
from app.models.expense import Expense, ExpenseParticipantSettlement
from app.models.installment import Installment, InstallmentPayment, InstallmentParticipantSettlement
from app.models.bill import Bill, BillPayment, BillParticipantSettlement
from app.models.loan import Loan, LoanPayment
from app.models.income import Income, IncomeParticipantSettlement, IncomeReceipt
from app.models.deduction import Deduction
from app.models.saved_mark import SavedMark
from app.finance import (
    ME_ID, active_bills as fetch_active_bills, active_installments as fetch_active_installments,
    compute_people_balances, deductions_map, item_deductions, resolved_incomes,
    effective_shares, effective_total, my_effective_share,
)

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _user_today(db: Session, user_id: int) -> date:
    row = db.query(UserSettings.reminder_utc_offset).filter(UserSettings.user_id == user_id).first()
    offset = row[0] if row and row[0] is not None else 8
    return (datetime.utcnow() + timedelta(hours=offset)).date()


def _income_given_away(inc, item_deds=None):
    """Sum of an income's shares assigned to anyone other than Me."""
    parts = inc.participants or []
    if not parts:
        return 0.0
    shares = effective_shares(inc.amount, parts, inc.participant_amounts, item_deds or [])
    return sum(v for pid, v in shares.items() if pid != ME_ID)


def _bill_period_amount(bill, bp_row):
    """Fixed bill amount, or fallback to BillPayment.amount_paid for variable bills."""
    if bill.amount is not None:
        return bill.amount
    return bp_row.amount_paid if bp_row and bp_row.amount_paid is not None else Decimal(0)


def _clear_saved_mark(db: Session, user_id: int, item_type: str, item_id: int, month: int, year: int, period: Optional[int]):
    q = db.query(SavedMark).filter(
        SavedMark.user_id == user_id,
        SavedMark.item_type == item_type,
        SavedMark.item_id == item_id,
        SavedMark.month == month,
        SavedMark.year == year,
    )
    q = q.filter(SavedMark.period == period) if period is not None else q.filter(SavedMark.period.is_(None))
    q.delete(synchronize_session=False)


def _parse_due_days(raw_due_day, dim: int) -> list[int]:
    days = []
    for part in str(raw_due_day or "").split(","):
        s = part.strip()
        if s.isdigit():
            days.append(min(max(int(s), 1), dim))
    return days or [1]


@router.get("/summary")
def get_summary(
    month: int = None,
    year: int = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = _user_today(db, current_user.id)
    m = month or today.month
    y = year or today.year
    dim = monthrange(y, m)[1]

    # Single-pass fetch of all month entities (reused by compute_people_balances too)
    deds = deductions_map(db, current_user, m, y)
    people = db.query(Person).filter(Person.user_id == current_user.id).all()
    incomes_with_pending = resolved_incomes(db, current_user, m, y, include_pending=True)
    month_incomes = [i for i in incomes_with_pending if not getattr(i, "pending", False)]

    month_expenses = db.query(Expense).filter(
        Expense.user_id == current_user.id,
        Expense.month == m,
        Expense.year == y,
    ).all()

    active_installments = fetch_active_installments(db, current_user, m, y)
    all_inst_payments = (
        db.query(InstallmentPayment)
        .filter(InstallmentPayment.installment_id.in_([i.id for i in active_installments]))
        .order_by(InstallmentPayment.year, InstallmentPayment.month, InstallmentPayment.period)
        .all()
        if active_installments else []
    )
    month_inst_paid = {
        (ip.installment_id, ip.period)
        for ip in all_inst_payments
        if ip.month == m and ip.year == y
    }

    active_bills = fetch_active_bills(db, current_user, m, y)
    bill_payments = (
        db.query(BillPayment).filter(
            BillPayment.month == m,
            BillPayment.year == y,
            BillPayment.bill_id.in_([b.id for b in active_bills]),
        ).all()
        if active_bills else []
    )
    bill_pay_map = {(bp.bill_id, bp.period): bp for bp in bill_payments}

    all_active_loans = (
        db.query(Loan)
        .options(selectinload(Loan.payments))
        .filter(Loan.user_id == current_user.id, Loan.status == "active")
        .all()
    )

    # Income totals (net of income deductions)
    total_income = sum(
        effective_total(i.amount, item_deductions(deds, "income", i.id))
        for i in month_incomes
    )
    income_given_away = sum(
        _income_given_away(i, item_deductions(deds, "income", i.id)) for i in month_incomes
    )

    # Expenses totals & category breakdown (computed in Python from single query, net of deductions)
    total_expenses = 0.0
    my_expenses_total = 0.0
    cat_totals: dict[str, float] = {}
    for exp in month_expenses:
        e_deds = item_deductions(deds, "expense", exp.id)
        eff = effective_total(exp.amount, e_deds)
        total_expenses += eff
        cat_totals[exp.category] = cat_totals.get(exp.category, 0.0) + eff
        shares = effective_shares(exp.amount, exp.participants, exp.participant_amounts, e_deds)
        others = sum(v for pid, v in shares.items() if pid != ME_ID)
        my_expenses_total += max(0.0, eff - others)

    # Bills totals (handles both monthly and biweekly + variable bills via amount_paid)
    total_bills = 0.0
    my_bills_total = 0.0
    bills_paid_amount = 0.0
    bills_unpaid_amount = 0.0
    unpaid_bills_count = 0

    seven_days = today + timedelta(days=7)
    upcoming = []

    for bill in active_bills:
        periods = (1, 2) if bill.frequency == "biweekly" else (None,)
        for prd in periods:
            bp = bill_pay_map.get((bill.id, prd))
            if bp is None and prd is None:
                # Backwards-compat fallback if a monthly bill had a period-tagged payment
                bp = next((p for p in bill_payments if p.bill_id == bill.id), None)
            amt = _bill_period_amount(bill, bp)
            b_deds = deds.get(("bill", bill.id, prd), []) if prd is not None else item_deductions(deds, "bill", bill.id)
            eff = effective_total(amt, b_deds)
            my_eff = my_effective_share(amt, bill.participants, bill.participant_amounts, b_deds)
            total_bills += eff
            my_bills_total += my_eff
            if bp is not None:
                bills_paid_amount += eff
            else:
                bills_unpaid_amount += eff
                unpaid_bills_count += 1
                day = min(max(int(bill.due_day or 1), 1), dim)
                if prd == 2 and day <= 15:
                    day = min(day + 15, dim)
                due_date = date(y, m, day)
                if today <= due_date <= seven_days:
                    upcoming.append({
                        "type": "bill",
                        "id": bill.id,
                        "name": bill.name,
                        "amount": round(eff, 2),
                        "due_date": due_date.isoformat(),
                    })

    # Installments totals & truly upcoming (next 7 days) items
    total_installments = 0.0
    my_installments_total = 0.0
    for inst in active_installments:
        due_days = _parse_due_days(inst.due_day, dim)
        periods = (1, 2) if inst.frequency == "biweekly" else (None,)
        for idx, prd in enumerate(periods):
            i_deds = deds.get(("installment", inst.id, prd), []) if prd is not None else item_deductions(deds, "installment", inst.id)
            eff = effective_total(inst.installment_amount, i_deds)
            my_eff = my_effective_share(inst.installment_amount, inst.participants, inst.participant_amounts, i_deds)
            total_installments += eff
            my_installments_total += my_eff

            is_paid = (inst.id, prd) in month_inst_paid
            if not is_paid and prd is None:
                is_paid = any(iid == inst.id for iid, _ in month_inst_paid)
            if not is_paid:
                day = due_days[idx] if idx < len(due_days) else due_days[-1]
                due_date = date(y, m, day)
                if today <= due_date <= seven_days:
                    upcoming.append({
                        "type": "installment",
                        "id": inst.id,
                        "name": inst.name,
                        "amount": round(eff, 2),
                        "due_date": due_date.isoformat(),
                    })

    upcoming.sort(key=lambda u: u["due_date"])

    loans_nearing = []
    for loan in all_active_loans:
        if loan.total_terms:
            remaining_terms = loan.total_terms - (loan.terms_paid or 0)
            if 0 < remaining_terms <= 3:
                loans_nearing.append({
                    "id": loan.id,
                    "direction": loan.direction,
                    "principal": float(loan.principal),
                    "terms_remaining": remaining_terms,
                })

    net_position = total_income - total_expenses - total_installments - total_bills
    my_income_total = total_income - income_given_away
    net_cash_mine = my_income_total - my_expenses_total - my_installments_total - my_bills_total

    people_balances = compute_people_balances(
        db, current_user, m, y,
        prefetched={
            "people": people,
            "loans": all_active_loans,
            "bills": active_bills,
            "bill_payments": bill_payments,
            "installments": active_installments,
            "all_inst_payments": all_inst_payments,
            "expenses": month_expenses,
            "incomes_with_pending": incomes_with_pending,
            "deds": deds,
        },
    )

    return {
        "month": m,
        "year": y,
        "total_income": round(total_income, 2),
        "total_expenses": round(total_expenses, 2),
        "total_installments": round(total_installments, 2),
        "total_bills": round(total_bills, 2),
        "unpaid_bills_count": unpaid_bills_count,
        "net_position": round(net_position, 2),
        "net_cash_mine": round(net_cash_mine, 2),
        "bills_paid_amount": round(bills_paid_amount, 2),
        "bills_unpaid_amount": round(bills_unpaid_amount, 2),
        "expenses_by_category": [
            {"category": cat, "total": round(tot, 2)}
            for cat, tot in sorted(cat_totals.items(), key=lambda x: -x[1])
        ],
        "upcoming_payments": upcoming,
        "loans_nearing_completion": loans_nearing,
        "people_balances": people_balances,
    }


class SettleItem(BaseModel):
    type: str                     # expense | bill | installment | loan | income
    id: int
    direction: str                # owed_to_me | i_owe
    person_id: int
    settle_period: Optional[int] = None
    amount: Optional[float] = None  # loans only: partial payment


class SettleRequest(BaseModel):
    month: int
    year: int
    items: list[SettleItem]


@router.post("/settle")
def settle_up(
    req: SettleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record a settle-up: clears the selected balance sources for one person."""
    settled = 0
    for item in req.items:
        if item.type == "expense":
            exp = db.query(Expense).filter(
                Expense.id == item.id, Expense.user_id == current_user.id).first()
            if not exp:
                continue
            if item.direction == "i_owe":
                exp.is_paid = True
                _clear_saved_mark(db, current_user.id, "expense", exp.id, req.month, req.year, None)
            else:
                exists = db.query(ExpenseParticipantSettlement).filter(
                    ExpenseParticipantSettlement.expense_id == exp.id,
                    ExpenseParticipantSettlement.person_id == item.person_id,
                    ExpenseParticipantSettlement.month == req.month,
                    ExpenseParticipantSettlement.year == req.year,
                    ExpenseParticipantSettlement.period.is_(None),
                ).first()
                if not exists:
                    db.add(ExpenseParticipantSettlement(
                        expense_id=exp.id, person_id=item.person_id,
                        month=req.month, year=req.year, period=None))
            settled += 1

        elif item.type == "bill":
            bill = db.query(Bill).filter(
                Bill.id == item.id, Bill.user_id == current_user.id).first()
            if not bill:
                continue
            if item.direction == "i_owe":
                q = db.query(BillPayment).filter(
                    BillPayment.bill_id == bill.id,
                    BillPayment.month == req.month, BillPayment.year == req.year)
                q = q.filter(BillPayment.period == item.settle_period) if item.settle_period is not None \
                    else q.filter(BillPayment.period.is_(None))
                if not q.first():
                    db.add(BillPayment(bill_id=bill.id, month=req.month, year=req.year,
                                       period=item.settle_period, amount_paid=bill.amount))
                _clear_saved_mark(db, current_user.id, "bill", bill.id, req.month, req.year, item.settle_period)
            else:
                q = db.query(BillParticipantSettlement).filter(
                    BillParticipantSettlement.bill_id == bill.id,
                    BillParticipantSettlement.person_id == item.person_id,
                    BillParticipantSettlement.month == req.month,
                    BillParticipantSettlement.year == req.year)
                q = q.filter(BillParticipantSettlement.period == item.settle_period) if item.settle_period is not None \
                    else q.filter(BillParticipantSettlement.period.is_(None))
                if not q.first():
                    db.add(BillParticipantSettlement(
                        bill_id=bill.id, person_id=item.person_id,
                        month=req.month, year=req.year, period=item.settle_period))
            settled += 1

        elif item.type == "installment":
            inst = db.query(Installment).filter(
                Installment.id == item.id, Installment.user_id == current_user.id).first()
            if not inst:
                continue
            if item.direction == "i_owe":
                q = db.query(InstallmentPayment).filter(
                    InstallmentPayment.installment_id == inst.id,
                    InstallmentPayment.month == req.month, InstallmentPayment.year == req.year)
                q = q.filter(InstallmentPayment.period == item.settle_period) if item.settle_period is not None \
                    else q.filter(InstallmentPayment.period.is_(None))
                if not q.first():
                    db.add(InstallmentPayment(installment_id=inst.id, month=req.month, year=req.year,
                                               period=item.settle_period))
                    inst.terms_paid = (inst.terms_paid or 0) + 1
                    if inst.terms_paid >= inst.total_terms:
                        inst.status = "completed"
                _clear_saved_mark(db, current_user.id, "installment", inst.id, req.month, req.year, item.settle_period)
            else:
                q = db.query(InstallmentParticipantSettlement).filter(
                    InstallmentParticipantSettlement.installment_id == inst.id,
                    InstallmentParticipantSettlement.person_id == item.person_id,
                    InstallmentParticipantSettlement.month == req.month,
                    InstallmentParticipantSettlement.year == req.year)
                q = q.filter(InstallmentParticipantSettlement.period == item.settle_period) if item.settle_period is not None \
                    else q.filter(InstallmentParticipantSettlement.period.is_(None))
                if not q.first():
                    db.add(InstallmentParticipantSettlement(
                        installment_id=inst.id, person_id=item.person_id,
                        month=req.month, year=req.year, period=item.settle_period))
            settled += 1

        elif item.type == "income":
            inc = db.query(Income).filter(
                Income.id == item.id, Income.user_id == current_user.id).first()
            if not inc:
                continue
            exists = db.query(IncomeParticipantSettlement).filter(
                IncomeParticipantSettlement.income_id == inc.id,
                IncomeParticipantSettlement.person_id == item.person_id,
                IncomeParticipantSettlement.direction == item.direction,
                IncomeParticipantSettlement.month == req.month,
                IncomeParticipantSettlement.year == req.year,
                IncomeParticipantSettlement.period.is_(None),
            ).first()
            if not exists:
                db.add(IncomeParticipantSettlement(
                    income_id=inc.id, person_id=item.person_id, direction=item.direction,
                    month=req.month, year=req.year, period=None))
            settled += 1

        elif item.type == "loan":
            loan = db.query(Loan).options(selectinload(Loan.payments)).filter(
                Loan.id == item.id, Loan.user_id == current_user.id).first()
            if not loan:
                continue
            paid = sum(float(p.amount) for p in loan.payments)
            remaining = float(loan.principal) - paid
            amt = min(item.amount if item.amount is not None else remaining, remaining)
            if amt > 0:
                db.add(LoanPayment(loan_id=loan.id, amount=amt, note="Settle-up"))
                loan.terms_paid = (loan.terms_paid or 0) + 1
                if paid + amt >= float(loan.principal) - 0.005:
                    loan.status = "settled"
                settled += 1

    db.commit()
    return {"ok": True, "settled": settled}


@router.get("/trends")
def get_trends(
    months: int = 6,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Last `months` months of income, expenses and my net cash, oldest first.
    Batched into ~7 queries total regardless of window length."""
    today = _user_today(db, current_user.id)
    months = max(1, min(months, 24))

    window = []
    m, y = today.month, today.year
    for _ in range(months):
        window.append((m, y))
        m -= 1
        if m == 0:
            m, y = 12, y - 1
    window.reverse()

    min_ym = window[0][1] * 100 + window[0][0]
    max_ym = window[-1][1] * 100 + window[-1][0]
    window_set = set(window)

    # Batch-load all relevant rows across the full window in 1 query per table
    one_off_incomes = db.query(Income).filter(
        Income.user_id == current_user.id,
        Income.is_recurring == False,  # noqa: E712
        Income.year * 100 + Income.month >= min_ym,
        Income.year * 100 + Income.month <= max_ym,
    ).all()
    rec_templates = db.query(Income).filter(
        Income.user_id == current_user.id,
        Income.is_recurring == True,  # noqa: E712
    ).all()
    rec_receipts = (
        db.query(IncomeReceipt).filter(
            IncomeReceipt.income_id.in_([t.id for t in rec_templates]),
            IncomeReceipt.year * 100 + IncomeReceipt.month >= min_ym,
            IncomeReceipt.year * 100 + IncomeReceipt.month <= max_ym,
        ).all()
        if rec_templates else []
    )
    receipt_map = {(r.income_id, r.month, r.year): r for r in rec_receipts}

    all_expenses = db.query(Expense).filter(
        Expense.user_id == current_user.id,
        Expense.year * 100 + Expense.month >= min_ym,
        Expense.year * 100 + Expense.month <= max_ym,
    ).all()
    all_bills = db.query(Bill).filter(
        Bill.user_id == current_user.id,
        Bill.start_year * 100 + Bill.start_month <= max_ym,
    ).all()
    all_bill_payments = (
        db.query(BillPayment).filter(
            BillPayment.bill_id.in_([b.id for b in all_bills]),
            BillPayment.year * 100 + BillPayment.month >= min_ym,
            BillPayment.year * 100 + BillPayment.month <= max_ym,
        ).all()
        if all_bills else []
    )
    all_installments = db.query(Installment).filter(
        Installment.user_id == current_user.id,
        Installment.start_year * 100 + Installment.start_month <= max_ym,
    ).all()
    all_deds = db.query(Deduction).filter(
        Deduction.user_id == current_user.id,
        Deduction.year * 100 + Deduction.month >= min_ym,
        Deduction.year * 100 + Deduction.month <= max_ym,
    ).all()

    # Group by (month, year)
    exp_by_my: dict[tuple[int, int], list] = {}
    for e in all_expenses:
        exp_by_my.setdefault((e.month, e.year), []).append(e)

    inc_by_my: dict[tuple[int, int], list] = {}
    for i in one_off_incomes:
        inc_by_my.setdefault((i.month, i.year), []).append(i)

    bp_by_my: dict[tuple[int, int], dict] = {}
    for bp in all_bill_payments:
        bp_by_my.setdefault((bp.month, bp.year), {})[(bp.bill_id, bp.period)] = bp

    deds_by_my: dict[tuple[int, int], dict] = {}
    for d in all_deds:
        if (d.month, d.year) in window_set:
            deds_by_my.setdefault((d.month, d.year), {}).setdefault((d.item_type, d.item_id, d.period), []).append(d)

    series = []
    for m, y in window:
        ym = y * 100 + m
        deds = deds_by_my.get((m, y), {})

        # Incomes for this month
        month_incs = list(inc_by_my.get((m, y), []))
        for t in rec_templates:
            started = (t.start_year or 0) * 100 + (t.start_month or 0) <= ym
            ended = t.end_year is not None and (t.end_year * 100 + (t.end_month or 12)) < ym
            if started and not ended:
                r = receipt_map.get((t.id, m, y))
                if r:
                    month_incs.append(type("IncProxy", (), {
                        "id": t.id,
                        "amount": r.amount_received if r.amount_received is not None else t.amount,
                        "participants": t.participants,
                        "participant_amounts": t.participant_amounts,
                    })())

        income = sum(effective_total(i.amount, item_deductions(deds, "income", i.id)) for i in month_incs)
        income_given_away = sum(_income_given_away(i, item_deductions(deds, "income", i.id)) for i in month_incs)

        # Expenses for this month
        expenses_gross = 0.0
        my_expenses = 0.0
        for e in exp_by_my.get((m, y), []):
            e_deds = item_deductions(deds, "expense", e.id)
            eff = effective_total(e.amount, e_deds)
            expenses_gross += eff
            shares = effective_shares(e.amount, e.participants, e.participant_amounts, e_deds)
            others = sum(v for pid, v in shares.items() if pid != ME_ID)
            my_expenses += max(0.0, eff - others)

        # Bills for this month
        bp_map = bp_by_my.get((m, y), {})
        my_bills = 0.0
        for b in all_bills:
            if b.start_year * 100 + b.start_month > ym:
                continue
            if b.end_year is not None and (b.end_year * 100 + (b.end_month or 12)) < ym:
                continue
            periods = (1, 2) if b.frequency == "biweekly" else (None,)
            for prd in periods:
                bp = bp_map.get((b.id, prd))
                amt = _bill_period_amount(b, bp)
                b_deds = deds.get(("bill", b.id, prd), []) if prd is not None else item_deductions(deds, "bill", b.id)
                my_bills += my_effective_share(amt, b.participants, b.participant_amounts, b_deds)

        # Installments active during this month (include historical completed ones that covered this month)
        my_installments = 0.0
        for inst in all_installments:
            start_idx = inst.start_year * 12 + (inst.start_month - 1)
            cur_idx = y * 12 + (m - 1)
            if cur_idx < start_idx:
                continue
            terms_per_month = 2 if inst.frequency == "biweekly" else 1
            duration_months = max(1, (inst.total_terms + terms_per_month - 1) // terms_per_month)
            if inst.status != "active" and cur_idx >= start_idx + duration_months:
                continue
            periods = (1, 2) if inst.frequency == "biweekly" else (None,)
            for prd in periods:
                i_deds = deds.get(("installment", inst.id, prd), []) if prd is not None else item_deductions(deds, "installment", inst.id)
                my_installments += my_effective_share(inst.installment_amount, inst.participants, inst.participant_amounts, i_deds)

        series.append({
            "month": m,
            "year": y,
            "label": date(y, m, 1).strftime("%b"),
            "income": round(income, 2),
            "expenses": round(expenses_gross, 2),
            "net_cash_mine": round((income - income_given_away) - my_expenses - my_bills - my_installments, 2),
        })

    return {"months": months, "series": series}


@router.get("/payoff-timeline")
def get_payoff_timeline(
    horizon: int = 24,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Debt & Installment Payoff Timeline:
    Projects monthly obligations for active installments and borrowed loans,
    showing when each finishes and how much monthly cashflow frees up."""
    today = _user_today(db, current_user.id)
    horizon = max(6, min(horizon, 48))

    installments = db.query(Installment).filter(
        Installment.user_id == current_user.id,
        Installment.status == "active",
    ).all()
    borrowed_loans = (
        db.query(Loan)
        .options(selectinload(Loan.payments))
        .filter(
            Loan.user_id == current_user.id,
            Loan.status == "active",
            Loan.direction == "borrowed",
        )
        .all()
    )
    people_map = {
        p.id: (p.nickname or p.name)
        for p in db.query(Person).filter(Person.user_id == current_user.id).all()
    }

    items = []
    cur_idx = today.year * 12 + (today.month - 1)

    for inst in installments:
        remaining_terms = max(0, (inst.total_terms or 0) - (inst.terms_paid or 0))
        if remaining_terms <= 0:
            continue
        terms_per_mo = 2 if inst.frequency == "biweekly" else 1
        my_term_amt = my_effective_share(inst.installment_amount, inst.participants, inst.participant_amounts, [])
        if my_term_amt <= 0:
            continue
        monthly_amt = my_term_amt * terms_per_mo
        months_left = (remaining_terms + terms_per_mo - 1) // terms_per_mo
        start_idx = max(cur_idx, inst.start_year * 12 + (inst.start_month - 1))
        end_idx = start_idx + months_left - 1
        end_year, end_month = divmod(end_idx, 12)
        end_month += 1
        items.append({
            "type": "installment",
            "id": inst.id,
            "name": inst.name,
            "monthly_amount": round(monthly_amt, 2),
            "remaining_balance": round(my_term_amt * remaining_terms, 2),
            "terms_paid": inst.terms_paid or 0,
            "total_terms": inst.total_terms,
            "months_left": months_left,
            "start_idx": start_idx,
            "end_idx": end_idx,
            "payoff_month": end_month,
            "payoff_year": end_year,
            "payoff_label": date(end_year, end_month, 1).strftime("%b %Y"),
            "frequency": inst.frequency or "monthly",
        })

    for loan in borrowed_loans:
        paid = sum(float(p.amount) for p in loan.payments)
        remaining_bal = max(0.0, float(loan.principal) - paid)
        if remaining_bal <= 0.005:
            continue
        person_label = people_map.get(loan.person_id, "Loan")
        total_terms = loan.total_terms or 0
        terms_paid = loan.terms_paid or 0
        remaining_terms = max(1, total_terms - terms_paid) if total_terms > 0 else None
        if remaining_terms:
            monthly_amt = remaining_bal / remaining_terms
            months_left = remaining_terms
            end_idx = cur_idx + months_left - 1
            end_year, end_month = divmod(end_idx, 12)
            end_month += 1
            payoff_label = date(end_year, end_month, 1).strftime("%b %Y")
        else:
            monthly_amt = 0.0
            months_left = None
            end_idx = None
            end_year = None
            end_month = None
            payoff_label = "Flexible"
        items.append({
            "type": "loan",
            "id": loan.id,
            "name": f"Loan · {person_label}",
            "monthly_amount": round(monthly_amt, 2),
            "remaining_balance": round(remaining_bal, 2),
            "terms_paid": terms_paid,
            "total_terms": total_terms or None,
            "months_left": months_left,
            "start_idx": cur_idx,
            "end_idx": end_idx,
            "payoff_month": end_month,
            "payoff_year": end_year,
            "payoff_label": payoff_label,
            "frequency": "monthly",
        })

    # Build monthly projection series
    scheduled_items = [it for it in items if it["end_idx"] is not None]
    max_end = max((it["end_idx"] for it in scheduled_items), default=cur_idx)
    chart_months = min(horizon, max(6, (max_end - cur_idx) + 2))

    current_monthly = sum(it["monthly_amount"] for it in scheduled_items if it["start_idx"] <= cur_idx <= it["end_idx"])
    series = []
    for offset in range(chart_months):
        idx = cur_idx + offset
        yr, mo0 = divmod(idx, 12)
        mo = mo0 + 1
        inst_total = sum(
            it["monthly_amount"] for it in scheduled_items
            if it["type"] == "installment" and it["start_idx"] <= idx <= it["end_idx"]
        )
        loan_total = sum(
            it["monthly_amount"] for it in scheduled_items
            if it["type"] == "loan" and it["start_idx"] <= idx <= it["end_idx"]
        )
        finishing = [it["name"] for it in scheduled_items if it["end_idx"] == idx]
        total_mo = inst_total + loan_total
        series.append({
            "month": mo,
            "year": yr,
            "label": date(yr, mo, 1).strftime("%b '%y"),
            "installments": round(inst_total, 2),
            "loans": round(loan_total, 2),
            "total": round(total_mo, 2),
            "freed_vs_now": round(max(0.0, current_monthly - total_mo), 2),
            "finishing": finishing,
        })

    items.sort(key=lambda it: (it["end_idx"] is None, it["end_idx"] or 0, -it["monthly_amount"]))
    next_milestone = next((it for it in items if it["end_idx"] is not None), None)
    debt_free_label = None
    if scheduled_items:
        df_yr, df_mo0 = divmod(max_end, 12)
        debt_free_label = date(df_yr, df_mo0 + 1, 1).strftime("%b %Y")

    # Strip internal index keys before returning
    clean_items = [{k: v for k, v in it.items() if k not in ("start_idx", "end_idx")} for it in items]

    return {
        "total_remaining_debt": round(sum(it["remaining_balance"] for it in items), 2),
        "current_monthly_obligation": round(current_monthly, 2),
        "debt_free_label": debt_free_label,
        "next_milestone": (
            {
                "name": next_milestone["name"],
                "payoff_label": next_milestone["payoff_label"],
                "months_left": next_milestone["months_left"],
                "monthly_freed": next_milestone["monthly_amount"],
            }
            if next_milestone else None
        ),
        "items": clean_items,
        "series": series,
    }
