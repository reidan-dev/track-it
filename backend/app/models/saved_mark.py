from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from datetime import datetime
from app.database import Base


class SavedMark(Base):
    """Marks that money has been set aside for a bill/installment/expense's
    period, before it's actually paid. Purely informational — unlike a
    payment, it has no effect on terms_paid, progress, or the Summary.
    """
    __tablename__ = "saved_marks"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    item_type = Column(String, nullable=False)        # bill | installment | expense
    item_id = Column(Integer, nullable=False)
    month = Column(Integer, nullable=False)
    year = Column(Integer, nullable=False)
    period = Column(Integer, nullable=True)           # 1 or 2 for biweekly; null otherwise
    created_at = Column(DateTime, default=datetime.utcnow)
