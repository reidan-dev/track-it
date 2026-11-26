"""add payable_to to installments

Revision ID: 1456ebd3b458
Revises: d2c6b8a3f1e7
Create Date: 2026-11-27 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '1456ebd3b458'
down_revision: Union[str, None] = 'd2c6b8a3f1e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('installments', sa.Column('payable_to', sa.Integer(), nullable=True))
    op.create_foreign_key(None, 'installments', 'people', ['payable_to'], ['id'])


def downgrade() -> None:
    op.drop_constraint(None, 'installments', type_='foreignkey')
    op.drop_column('installments', 'payable_to')
