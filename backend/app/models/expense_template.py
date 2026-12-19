from sqlalchemy import Column, Integer, String, Numeric, DateTime, ForeignKey, Text, JSON
from sqlalchemy.orm import relationship
from datetime import datetime
from app.database import Base


class ExpenseTemplate(Base):
    """Saved 1-tap preset for frequent daily expenses (commute, coffee, etc.)."""
    __tablename__ = "expense_templates"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    name = Column(String, nullable=False)
    amount = Column(Numeric(12, 2), nullable=False)
    category = Column(String, nullable=False)
    payment_method = Column(String, nullable=True)
    note = Column(Text, nullable=True)
    participants = Column(JSON, default=list)
    participant_amounts = Column(JSON, default=dict)
    use_count = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="expense_templates")
