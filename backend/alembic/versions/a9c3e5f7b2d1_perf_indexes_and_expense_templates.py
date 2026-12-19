"""add performance indexes, shared tracker unique constraint, and expense templates

Revision ID: a9c3e5f7b2d1
Revises: f1fc3241a70f
Create Date: 2026-12-19 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a9c3e5f7b2d1'
down_revision: Union[str, None] = 'f1fc3241a70f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


INDEXES = [
    ("ix_expenses_user_year_month", "expenses", ["user_id", "year", "month"]),
    ("ix_expense_settlements_exp_ym", "expense_participant_settlements", ["expense_id", "year", "month"]),
    ("ix_bills_user_id", "bills", ["user_id"]),
    ("ix_bill_payments_bill_ym", "bill_payments", ["bill_id", "year", "month"]),
    ("ix_bill_settlements_bill_ym", "bill_participant_settlements", ["bill_id", "year", "month"]),
    ("ix_installments_user_status", "installments", ["user_id", "status"]),
    ("ix_installment_payments_inst_ym", "installment_payments", ["installment_id", "year", "month"]),
    ("ix_installment_settlements_inst_ym", "installment_participant_settlements", ["installment_id", "year", "month"]),
    ("ix_incomes_user_rec_ym", "incomes", ["user_id", "is_recurring", "year", "month"]),
    ("ix_income_receipts_inc_ym", "income_receipts", ["income_id", "year", "month"]),
    ("ix_income_settlements_inc_ym", "income_participant_settlements", ["income_id", "year", "month"]),
    ("ix_loans_user_status", "loans", ["user_id", "status"]),
    ("ix_loan_payments_loan_id", "loan_payments", ["loan_id"]),
    ("ix_deductions_user_ym", "deductions", ["user_id", "year", "month"]),
    ("ix_saved_marks_user_ym", "saved_marks", ["user_id", "year", "month"]),
    ("ix_shared_tracker_rows_user_id", "shared_tracker_rows", ["user_id"]),
    ("ix_shared_tracker_entries_row_ym", "shared_tracker_entries", ["row_id", "year", "month"]),
    ("ix_shared_tracker_entries_linked", "shared_tracker_entries", ["linked_record_type", "linked_record_id"]),
    ("ix_people_user_id", "people", ["user_id"]),
    ("ix_payment_methods_user_id", "payment_methods", ["user_id"]),
]


def upgrade() -> None:
    for name, table, cols in INDEXES:
        op.create_index(name, table, cols, unique=False)

    # Deduplicate any accidental duplicate shared_tracker_entries before adding unique constraint
    op.execute(
        """
        DELETE FROM shared_tracker_entries
        WHERE id NOT IN (
            SELECT MIN(id)
            FROM shared_tracker_entries
            GROUP BY row_id, month, year
        )
        """
    )
    op.create_unique_constraint(
        "uq_shared_tracker_entry_row_month_year",
        "shared_tracker_entries",
        ["row_id", "month", "year"],
    )

    op.create_table(
        "expense_templates",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("category", sa.String(), nullable=False),
        sa.Column("payment_method", sa.String(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("participants", sa.JSON(), nullable=True),
        sa.Column("participant_amounts", sa.JSON(), nullable=True),
        sa.Column("use_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_expense_templates_id", "expense_templates", ["id"], unique=False)
    op.create_index("ix_expense_templates_user_id", "expense_templates", ["user_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_expense_templates_user_id", table_name="expense_templates")
    op.drop_index("ix_expense_templates_id", table_name="expense_templates")
    op.drop_table("expense_templates")

    op.drop_constraint(
        "uq_shared_tracker_entry_row_month_year",
        "shared_tracker_entries",
        type_="unique",
    )
    for name, table, _ in reversed(INDEXES):
        op.drop_index(name, table_name=table)
