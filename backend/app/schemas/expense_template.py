from pydantic import BaseModel, field_validator
from typing import Optional
from decimal import Decimal


class ExpenseTemplateCreate(BaseModel):
    name: str
    amount: Decimal
    category: str
    payment_method: Optional[str] = None
    note: Optional[str] = None
    participants: list[int] = [0]
    participant_amounts: dict = {}


class ExpenseTemplateUpdate(BaseModel):
    name: Optional[str] = None
    amount: Optional[Decimal] = None
    category: Optional[str] = None
    payment_method: Optional[str] = None
    note: Optional[str] = None
    participants: Optional[list[int]] = None
    participant_amounts: Optional[dict] = None


class ExpenseTemplateOut(BaseModel):
    id: int
    user_id: int
    name: str
    amount: Decimal
    category: str
    payment_method: Optional[str] = None
    note: Optional[str] = None
    participants: list[int] = [0]
    participant_amounts: dict = {}
    use_count: int = 0

    @field_validator("participants", mode="before")
    @classmethod
    def coerce_participants(cls, v):
        return v if v is not None else [0]

    @field_validator("participant_amounts", mode="before")
    @classmethod
    def coerce_participant_amounts(cls, v):
        return v if v is not None else {}

    class Config:
        from_attributes = True
