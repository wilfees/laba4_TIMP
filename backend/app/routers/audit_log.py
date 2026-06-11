from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import schemas
from ..dependencies import get_db, require_roles
from ..models import AuditLog, User

router = APIRouter(tags=["audit_log"])


@router.get("", response_model=schemas.PaginatedResponse[schemas.AuditLogRead])
def list_audit_log(
    user_id: int | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> schemas.PaginatedResponse[schemas.AuditLogRead]:
    query = db.query(AuditLog)

    if user_id is not None:
        query = query.filter(AuditLog.user_id == user_id)
    if action is not None:
        query = query.filter(AuditLog.action == action)
    if entity_type is not None:
        query = query.filter(AuditLog.entity_type == entity_type)
    if date_from is not None:
        query = query.filter(AuditLog.created_at >= date_from)
    if date_to is not None:
        query = query.filter(AuditLog.created_at <= date_to)

    total = query.count()
    items = query.order_by(AuditLog.id.desc()).offset(skip).limit(limit).all()
    return schemas.PaginatedResponse[schemas.AuditLogRead](
        items=items,
        total=total,
        page=(skip // limit) + 1 if limit else 1,
        size=limit,
    )
