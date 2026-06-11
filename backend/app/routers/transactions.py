from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import schemas
from ..dependencies import get_current_user, get_db, require_roles
from ..models import KeyTransaction, User

router = APIRouter(tags=["transactions"])


@router.get("", response_model=schemas.PaginatedResponse[schemas.KeyTransactionRead])
def list_transactions(
    employee_id: int | None = None,
    key_id: int | None = None,
    status: schemas.TransactionStatusType | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> schemas.PaginatedResponse[schemas.KeyTransactionRead]:
    query = db.query(KeyTransaction)

    if employee_id is not None:
        query = query.filter(KeyTransaction.employee_id == employee_id)
    if key_id is not None:
        query = query.filter(KeyTransaction.key_id == key_id)
    if status is not None:
        query = query.filter(KeyTransaction.status == status)
    if date_from is not None:
        query = query.filter(KeyTransaction.issued_at >= date_from)
    if date_to is not None:
        query = query.filter(KeyTransaction.issued_at <= date_to)

    total = query.count()
    items = query.order_by(KeyTransaction.id.desc()).offset(skip).limit(limit).all()
    return schemas.PaginatedResponse[schemas.KeyTransactionRead](
        items=items,
        total=total,
        page=(skip // limit) + 1 if limit else 1,
        size=limit,
    )


@router.get("/current-issued", response_model=list[schemas.KeyTransactionRead])
def list_current_issued(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> list[KeyTransaction]:
    return (
        db.query(KeyTransaction)
        .filter(KeyTransaction.status == "active")
        .order_by(KeyTransaction.id.desc())
        .all()
    )


@router.get("/my", response_model=list[schemas.KeyTransactionRead])
def list_my_transactions(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("employee")),
) -> list[KeyTransaction]:
    # TODO: link users to employees before returning personal transactions.
    return []
