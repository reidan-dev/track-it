from pydantic import BaseModel
from typing import Optional
from datetime import datetime


class SavedMarkOut(BaseModel):
    id: int
    user_id: int
    item_type: str
    item_id: int
    month: int
    year: int
    period: Optional[int] = None
    created_at: datetime

    class Config:
        from_attributes = True
