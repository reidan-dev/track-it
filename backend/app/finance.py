"""Shared finance helpers: participant splits and per-person balances.

Kept separate from the dashboard router so the reminder scheduler can compute
the same numbers without depending on the request layer.
"""
from sqlalchemy.orm import selectinload
from app.models.person import Person
from app.models.loan import Loan
from app.models.bill import Bill, BillPayment, BillParticipantSettlement
from app.models.installment import Installment, InstallmentPayment, InstallmentParticipantSettlement
from app.models.expense import Expense, ExpenseParticipantSettlement
from app.models.income import Income, IncomeParticipantSettlement, IncomeReceipt
from app.models.deduction import Deduction
from types import SimpleNamespace

ME_ID = 0  # sentinel for "Me" in participants lists


def participant_share(total, participants, participant_amounts, pid):
    """A person's share of an amount, respecting custom per-person splits."""
    if not total:
        return 0.0
    custom = (participant_amounts or {}).get(str(pid))
    if custom is not None and custom != "":
        return float(custom)
    count = len(participants) if participants else 1
    return float(total) / count


def my_share(total, participants, participant_amounts):
    """My (the user's) share of an amount.
    Empty participants => entirely mine; non-empty without Me => belongs to someone else (0)."""
    if not total:
        return 0.0
    parts = participants or []
    if not parts:
        return float(total)
    if ME_ID not in parts:
        return 0.0
    return participant_share(total, parts, participant_amounts, ME_ID)


def effective_shares(total, participants, participant_amounts, deductions):
    """Per-person shares after this period's deductions.

    A deduction attributed to a participant covers that person's share first;
    the excess, plus any unattributed (generic) deductions, shrinks everyone's
    remaining shares proportionally — which also scales custom splits.
    """
    parts = participants or []
    shares = {pid: participant_share(total, parts, participant_amounts, pid) for pid in parts}
    pool = 0.0
    for d in deductions or []:
        amt = float(d.amount or 0)
        if d.person_id is not None and d.person_id in shares:
            covered = min(amt, shares[d.person_id])
            shares[d.person_id] -= covered
            pool += amt - covered
        else:
            pool += amt
    remaining = sum(shares.values())
    if pool > 0 and remaining > 0:
        ratio = max(0.0, 1.0 - pool / remaining)
        shares = {pid: sh * ratio for pid, sh in shares.items()}
    return shares


def effective_total(total, deductions):
    """Amount left after deductions (what's still owed to the outside payee)."""
    deducted = sum(float(d.amount or 0) for d in deductions or [])
    return max(0.0, float(total or 0) - deducted)


def my_effective_share(total, participants, participant_amounts, deductions):
    """My cost after deductions: full remainder if unsplit, 0 if owned solely by someone else."""
    parts = participants or []
    if not parts:
        return effective_total(total, deductions)
    if ME_ID not in parts:
        return 0.0
    return effective_shares(total, parts, participant_amounts, deductions).get(ME_ID, 0.0)


def deduction_source_extra(total, participants, participant_amounts, deductions):
    """Extra fields for a balance source when deductions apply, so the UI can
    show the derivation (e.g. "4,000 − 2,000 = 2,000 ÷ 4 = 500").
    equal_split is True when the simple ÷-count formula holds: no custom
    amounts and no person-attributed deductions."""
    ded_total = sum(float(d.amount or 0) for d in deductions or [])
    if ded_total <= 0:
        return {}
    parts = participants or []
    pa = participant_amounts or {}
    equal = all(d.person_id is None for d in deductions) and not any(
        pa.get(str(p)) not in (None, "") for p in parts)
    notes = "; ".join(d.note for d in deductions if d.note)
    return {
        "orig_amount": round(float(total or 0), 2),
        "deducted": round(ded_total, 2),
        "share_count": len(parts) if parts else 1,
        "equal_split": equal,
        **({"ded_note": notes} if notes else {}),
    }


def deductions_map(db, user, month, year):
    """This month's deductions keyed by (item_type, item_id, period)."""
    rows = db.query(Deduction).filter(
        Deduction.user_id == user.id,
        Deduction.month == month,
        Deduction.year == year,
    ).all()
    out = {}
    for d in rows:
        out.setdefault((d.item_type, d.item_id, d.period), []).append(d)
    return out


def item_deductions(deds, item_type, item_id):
    """All of an item's deductions this month, across periods."""
    return [d for key, rows in deds.items() if key[0] == item_type and key[1] == item_id for d in rows]


def period_of(due_day):
    """Map a due day (1–31, or "5, 20") to biweekly period 1 or 2."""
    try:
        d = int(str(due_day).split(",")[0].strip())
    except (ValueError, AttributeError, TypeError):
        return 1
    return 1 if d <= 15 else 2


def i_am_participant(participants):
    """True if I share this entry (or no participants set ⇒ entirely mine)."""
    parts = participants or []
    return (not parts) or (ME_ID in parts)


def has_split(participants):
    """True if anyone other than me is attached."""
    parts = participants or []
    return any(p != ME_ID for p in parts)


def active_bills(db, user, month, year):
    return db.query(Bill).filter(
        Bill.user_id == user.id,
        Bill.start_year * 100 + Bill.start_month <= year * 100 + month,
    ).filter(
        (Bill.end_year == None) | (Bill.end_year * 100 + (Bill.end_month or 12) >= year * 100 + month)
    ).all()


def active_installments(db, user, month, year):
    return db.query(Installment).filter(
        Installment.user_id == user.id,
        Installment.status == "active",
        Installment.start_year * 100 + Installment.start_month <= year * 100 + month,
    ).all()


def installment_term(payment_history, inst, month, year, item_paid, paid_check, unpaid_rank=1):
    """Which term number a specific month/period represents.

    terms_paid is user-editable directly — bootstrapping a loan that already
    had payments before it was entered here, with no InstallmentPayment rows
    to match — so it can run ahead of len(payment_history). That gap is a
    constant "bootstrap offset" (terms_paid minus however many payments are
    actually tracked in-app), which stays fixed as more months get paid. A
    paid occurrence's term is that offset plus its 1-based rank among this
    installment's tracked payments sorted chronologically — a fixed position
    that doesn't drift later. An unpaid occurrence has no rank to look up, so
    it's the next term(s) due (terms_paid + unpaid_rank) — unpaid_rank lets a
    biweekly installment's two unpaid periods in the same month get
    consecutive numbers instead of both showing the same "next due" term.
    """
    total = inst.total_terms
    offset = max(0, (inst.terms_paid or 0) - len(payment_history))
    if item_paid:
        for idx, ip in enumerate(payment_history):
            if ip.month == month and ip.year == year and (paid_check is None or ip.period == paid_check):
                return max(1, min(offset + idx + 1, total))
    return min((inst.terms_paid or 0) + unpaid_rank, total)


def _relevant_periods(frequency, due_day, period):
    base = [1, 2] if frequency == "biweekly" else [period_of(due_day)]
    if period is None:
        return base
    return [period] if period in base else []


def resolved_incomes(db, user, month, year, include_pending=False):
    """This month's incomes: one-off entries logged for this month/year, plus
    recurring templates that have been explicitly marked "received" for this
    month/year. By default a recurring template with no receipt contributes
    nothing — that's what keeps totals/net cash from counting money that
    hasn't actually come in. Pass include_pending=True (used for the People
    Balances list, so people can see what to settle ahead of time) to also
    include not-yet-received templates using their default amount, flagged
    `pending=True`. Recurring occurrences come back as lightweight proxies
    under the template's own id, so every other piece of income logic
    (deductions, settlements, participant shares, payable_from) can treat
    them exactly like a real Income row without any special-casing.
    """
    one_off = db.query(Income).filter(
        Income.user_id == user.id, Income.is_recurring == False,
        Income.month == month, Income.year == year,
    ).all()

    templates = db.query(Income).filter(
        Income.user_id == user.id, Income.is_recurring == True,
        Income.start_year * 100 + Income.start_month <= year * 100 + month,
    ).filter(
        (Income.end_year == None) | (Income.end_year * 100 + (Income.end_month or 12) >= year * 100 + month)
    ).all()
    receipts = {
        r.income_id: r for r in db.query(IncomeReceipt).filter(
            IncomeReceipt.month == month, IncomeReceipt.year == year,
            IncomeReceipt.income_id.in_([t.id for t in templates]),
        ).all()
    } if templates else {}

    resolved = list(one_off)
    for t in templates:
        receipt = receipts.get(t.id)
        if receipt:
            resolved.append(SimpleNamespace(
                id=t.id, source=t.source,
                amount=receipt.amount_received if receipt.amount_received is not None else t.amount,
                period=receipt.period, participants=t.participants, participant_amounts=t.participant_amounts,
                earned_by=t.earned_by, payable_from=t.payable_from, pending=False,
            ))
        elif include_pending:
            resolved.append(SimpleNamespace(
                id=t.id, source=t.source, amount=t.amount, period=t.period,
                participants=t.participants, participant_amounts=t.participant_amounts,
                earned_by=t.earned_by, payable_from=t.payable_from, pending=True,
            ))
    return resolved


def compute_people_balances(db, user, month, year, period=None, prefetched=None):
    """Per-person balances for the given month — the single source of truth
    shared by the web dashboard and the Telegram bot.

    Optional `prefetched` dict lets callers (like dashboard summary) reuse already
    fetched rows for this month instead of querying every table twice.
    """
    pf = prefetched or {}
    people = pf.get("people") if "people" in pf else db.query(Person).filter(Person.user_id == user.id).all()
    people_map = {p.id: p for p in people}
    loans = (
        pf["loans"]
        if "loans" in pf
        else db.query(Loan).options(selectinload(Loan.payments)).filter(
            Loan.user_id == user.id, Loan.status == "active"
        ).all()
    )
    bills = pf["bills"] if "bills" in pf else active_bills(db, user, month, year)
    installments = pf["installments"] if "installments" in pf else active_installments(db, user, month, year)
    deds = pf["deds"] if "deds" in pf else deductions_map(db, user, month, year)

    bal: dict[int, list] = {}

    def _add(pid, direction, type_, label, amount, prd, **extra):
        if pid not in people_map or amount is None or amount <= 0:
            return
        src = {
            "type": type_,
            "label": label,
            "amount": round(float(amount), 2),
            "period": prd,
            "direction": direction,
        }
        src.update(extra)
        bal.setdefault(pid, []).append(src)

    # 1. Loans — remaining balance (no period)
    for loan in loans:
        paid = sum(float(p.amount) for p in loan.payments)
        remaining = float(loan.principal) - paid
        if remaining <= 0:
            continue
        direction = "owed_to_me" if loan.direction == "lent" else "i_owe"
        _add(loan.person_id, direction, "loan", "Loan", remaining, None, id=loan.id)

    # 2. Bills this month
    bill_payments = (
        pf["bill_payments"]
        if "bill_payments" in pf
        else (
            db.query(BillPayment).filter(
                BillPayment.month == month, BillPayment.year == year,
                BillPayment.bill_id.in_([b.id for b in bills]),
            ).all() if bills else []
        )
    )
    bill_settled = {
        (s.bill_id, s.person_id, s.period)
        for s in db.query(BillParticipantSettlement).filter(
            BillParticipantSettlement.month == month, BillParticipantSettlement.year == year,
            BillParticipantSettlement.bill_id.in_([b.id for b in bills]),
        ).all()
    } if bills else set()

    def _bill_payment_row(bid, prd):
        for bp in bill_payments:
            if bp.bill_id == bid and (prd is None or bp.period == prd):
                return bp
        return None

    for bill in bills:
        parts = bill.participants or []
        non_me = [p for p in parts if p != ME_ID]
        split = len(non_me) > 0
        for prd in _relevant_periods(bill.frequency, bill.due_day, period):
            paid_check = prd if bill.frequency == "biweekly" else None
            bp_row = _bill_payment_row(bill.id, paid_check)
            item_paid = bp_row is not None
            bill_amt = bill.amount if bill.amount is not None else (bp_row.amount_paid if bp_row else None)
            settle_period = prd if bill.frequency == "biweekly" else None
            bill_deds = deds.get(("bill", bill.id, settle_period), [])
            shares = effective_shares(bill_amt, parts, bill.participant_amounts, bill_deds)
            ded_extra = deduction_source_extra(bill_amt, parts, bill.participant_amounts, bill_deds)
            for pid in non_me:
                if (bill.id, pid, settle_period) in bill_settled:
                    continue
                extra = dict(ded_extra, base_share=round(
                    participant_share(bill_amt, parts, bill.participant_amounts, pid), 2)) if ded_extra else {}
                _add(pid, "owed_to_me", "bill", bill.name, shares.get(pid), prd, split=split,
                     id=bill.id, settle_period=settle_period, awaiting=item_paid, **extra)
            if bill.payable_to and not item_paid:
                extra = dict(ded_extra, base_share=round(float(bill_amt or 0), 2)) if ded_extra else {}
                _add(bill.payable_to, "i_owe", "bill", bill.name,
                     effective_total(bill_amt, bill_deds), prd, split=split,
                     id=bill.id, settle_period=paid_check, **extra)

    # 3. Installments this month (single query for full history, slice current month in Python)
    inst_payment_history = {}
    inst_payments = []
    if installments:
        all_ip = (
            pf["all_inst_payments"]
            if "all_inst_payments" in pf
            else db.query(InstallmentPayment).filter(
                InstallmentPayment.installment_id.in_([i.id for i in installments]),
            ).order_by(InstallmentPayment.year, InstallmentPayment.month, InstallmentPayment.period).all()
        )
        for ip in all_ip:
            inst_payment_history.setdefault(ip.installment_id, []).append(ip)
            if ip.month == month and ip.year == year:
                inst_payments.append(ip)
    inst_settled = {
        (s.installment_id, s.person_id, s.period)
        for s in db.query(InstallmentParticipantSettlement).filter(
            InstallmentParticipantSettlement.month == month,
            InstallmentParticipantSettlement.year == year,
            InstallmentParticipantSettlement.installment_id.in_([i.id for i in installments]),
        ).all()
    } if installments else set()

    def _inst_paid(iid, prd):
        return any(ip.installment_id == iid and (prd is None or ip.period == prd) for ip in inst_payments)

    for inst in installments:
        parts = inst.participants or []
        non_me = [p for p in parts if p != ME_ID]
        if not non_me and not inst.payable_to:
            continue
        unpaid_rank = 1  # bumps for each unpaid period so a biweekly month's two get consecutive terms
        for prd in _relevant_periods(inst.frequency, inst.due_day, period):
            paid_check = prd if inst.frequency == "biweekly" else None
            item_paid = _inst_paid(inst.id, paid_check)
            term = installment_term(inst_payment_history.get(inst.id, []), inst, month, year,
                                     item_paid, paid_check, unpaid_rank)
            if not item_paid:
                unpaid_rank += 1
            settle_period = prd if inst.frequency == "biweekly" else None
            inst_deds = deds.get(("installment", inst.id, settle_period), [])
            shares = effective_shares(inst.installment_amount, parts, inst.participant_amounts, inst_deds)
            ded_extra = deduction_source_extra(inst.installment_amount, parts, inst.participant_amounts, inst_deds)
            for pid in non_me:
                if (inst.id, pid, settle_period) in inst_settled:
                    continue
                extra = dict(ded_extra, base_share=round(
                    participant_share(inst.installment_amount, parts, inst.participant_amounts, pid), 2)) if ded_extra else {}
                _add(pid, "owed_to_me", "installment", inst.name, shares.get(pid), prd,
                     term=term, total_terms=inst.total_terms, split=True,
                     id=inst.id, settle_period=settle_period, awaiting=item_paid, **extra)
            if inst.payable_to and not item_paid:
                extra = dict(ded_extra, base_share=round(float(inst.installment_amount or 0), 2)) if ded_extra else {}
                _add(inst.payable_to, "i_owe", "installment", inst.name,
                     effective_total(inst.installment_amount, inst_deds), prd,
                     term=term, total_terms=inst.total_terms, split=True,
                     id=inst.id, settle_period=paid_check, **extra)

    # 4. Expenses this month
    expenses = (
        pf["expenses"]
        if "expenses" in pf
        else db.query(Expense).filter(
            Expense.user_id == user.id, Expense.month == month, Expense.year == year,
        ).all()
    )
    exp_settled = {
        (s.expense_id, s.person_id) for s in db.query(ExpenseParticipantSettlement).filter(
            ExpenseParticipantSettlement.expense_id.in_([e.id for e in expenses]),
            ExpenseParticipantSettlement.month == month, ExpenseParticipantSettlement.year == year,
        ).all()
    } if expenses else set()

    for exp in expenses:
        if period is not None and exp.period != period:
            continue
        parts = exp.participants or []
        non_me = [p for p in parts if p != ME_ID]
        label = exp.name or exp.note or exp.category
        split = len(parts) > 1

        exp_deds = deds.get(("expense", exp.id, None), [])
        shares = effective_shares(exp.amount, parts, exp.participant_amounts, exp_deds)
        ded_extra = deduction_source_extra(exp.amount, parts, exp.participant_amounts, exp_deds)

        creditor = exp.payable_to or (exp.paid_by if exp.paid_by not in (None, ME_ID) else None)
        if creditor and not exp.is_paid:
            extra = dict(ded_extra, base_share=round(float(exp.amount or 0), 2)) if ded_extra else {}
            _add(creditor, "i_owe", "expense", label, effective_total(exp.amount, exp_deds),
                 exp.period, split=split, id=exp.id, **extra)

        participants_cleared = exp.is_paid and not creditor
        for pid in non_me:
            if participants_cleared or (exp.id, pid) in exp_settled:
                continue
            extra = dict(ded_extra, base_share=round(
                participant_share(exp.amount, parts, exp.participant_amounts, pid), 2)) if ded_extra else {}
            _add(pid, "owed_to_me", "expense", label, shares.get(pid), exp.period, split=split, id=exp.id,
                 awaiting=creditor is None or exp.is_paid, **extra)

    # 5. Shared incomes this month — a participant's share is a credit: it
    # makes them owe me less / me owe them more, so it's added as "i_owe".
    incomes = (
        pf["incomes_with_pending"]
        if "incomes_with_pending" in pf
        else resolved_incomes(db, user, month, year, include_pending=True)
    )
    # Keyed by direction too: the same person can be both payable_from (owed_to_me)
    # and a participant (i_owe) on the same income, and settling one shouldn't settle the other.
    inc_settled = {
        (s.income_id, s.person_id, s.direction) for s in db.query(IncomeParticipantSettlement).filter(
            IncomeParticipantSettlement.income_id.in_([i.id for i in incomes]),
            IncomeParticipantSettlement.month == month, IncomeParticipantSettlement.year == year,
        ).all()
    } if incomes else set()

    for inc in incomes:
        if period is not None and inc.period != period:
            continue

        pending = getattr(inc, "pending", False)

        inc_deds = item_deductions(deds, "income", inc.id)
        # payable_from: someone owes me this income's net amount until settled.
        if inc.payable_from and inc.payable_from != ME_ID and (inc.id, inc.payable_from, "owed_to_me") not in inc_settled:
            _add(inc.payable_from, "owed_to_me", "income", inc.source, effective_total(inc.amount, inc_deds), inc.period,
                 id=inc.id, earned_by=inc.earned_by, pending=pending)

        parts = inc.participants or []
        non_me = [p for p in parts if p != ME_ID]
        if not non_me:
            continue
        shares = effective_shares(inc.amount, parts, inc.participant_amounts, inc_deds)
        ded_extra = deduction_source_extra(inc.amount, parts, inc.participant_amounts, inc_deds)
        for pid in non_me:
            if (inc.id, pid, "i_owe") in inc_settled:
                continue
            extra = {
                "orig_amount": round(float(inc.amount or 0), 2),
                "share_count": len(parts) if parts else 1,
            }
            if ded_extra:
                extra.update(ded_extra)
                extra["base_share"] = round(participant_share(inc.amount, parts, inc.participant_amounts, pid), 2)
            _add(pid, "i_owe", "income", inc.source, shares.get(pid), inc.period,
                 split=len(parts) > 1, id=inc.id, earned_by=inc.earned_by, pending=pending, **extra)

    result = []
    for pid, sources in bal.items():
        owed = round(sum(s["amount"] for s in sources if s["direction"] == "owed_to_me"), 2)
        owe = round(sum(s["amount"] for s in sources if s["direction"] == "i_owe"), 2)
        if owed <= 0 and owe <= 0:
            continue
        p = people_map[pid]
        result.append({
            "person_id": pid,
            "name": p.nickname or p.name,
            "full_name": p.name,
            "nickname": p.nickname,
            "emoji": p.emoji,
            "color": p.color,
            "they_owe_me": owed,
            "i_owe_them": owe,
            "net": round(owed - owe, 2),
            "sources": sources,
        })
    result.sort(key=lambda x: -abs(x["net"]))
    return result
