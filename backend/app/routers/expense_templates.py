from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.auth import get_current_user
from app.models.user import User
from app.models.expense_template import ExpenseTemplate
from app.schemas.expense_template import (
    ExpenseTemplateCreate,
    ExpenseTemplateUpdate,
    ExpenseTemplateOut,
)

router = APIRouter(prefix="/expense-templates", tags=["expense-templates"])


@router.get("", response_model=list[ExpenseTemplateOut])
def list_templates(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(ExpenseTemplate)
        .filter(ExpenseTemplate.user_id == current_user.id)
        .order_by(ExpenseTemplate.use_count.desc(), ExpenseTemplate.id.desc())
        .all()
    )


@router.post("", response_model=ExpenseTemplateOut, status_code=201)
def create_template(
    data: ExpenseTemplateCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tpl = ExpenseTemplate(user_id=current_user.id, **data.model_dump())
    db.add(tpl)
    db.commit()
    db.refresh(tpl)
    return tpl


@router.put("/{tpl_id}", response_model=ExpenseTemplateOut)
def update_template(
    tpl_id: int,
    data: ExpenseTemplateUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tpl = db.query(ExpenseTemplate).filter(
        ExpenseTemplate.id == tpl_id, ExpenseTemplate.user_id == current_user.id
    ).first()
    if not tpl:
        raise HTTPException(status_code=404, detail="Template not found")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(tpl, field, value)
    db.commit()
    db.refresh(tpl)
    return tpl


@router.post("/{tpl_id}/use", response_model=ExpenseTemplateOut)
def increment_template_use(
    tpl_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tpl = db.query(ExpenseTemplate).filter(
        ExpenseTemplate.id == tpl_id, ExpenseTemplate.user_id == current_user.id
    ).first()
    if not tpl:
        raise HTTPException(status_code=404, detail="Template not found")
    tpl.use_count = (tpl.use_count or 0) + 1
    db.commit()
    db.refresh(tpl)
    return tpl


@router.delete("/{tpl_id}", status_code=204)
def delete_template(
    tpl_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tpl = db.query(ExpenseTemplate).filter(
        ExpenseTemplate.id == tpl_id, ExpenseTemplate.user_id == current_user.id
    ).first()
    if not tpl:
        raise HTTPException(status_code=404, detail="Template not found")
    db.delete(tpl)
    db.commit()
