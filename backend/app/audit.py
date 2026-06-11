from sqlalchemy.orm import Session

from .models import AuditLog

USER_REGISTERED = "USER_REGISTERED"
LOGIN_SUCCESS = "LOGIN_SUCCESS"
LOGIN_FAILED = "LOGIN_FAILED"
EMPLOYEE_CREATED = "EMPLOYEE_CREATED"
EMPLOYEE_UPDATED = "EMPLOYEE_UPDATED"
EMPLOYEE_DELETED = "EMPLOYEE_DELETED"
ROOM_CREATED = "ROOM_CREATED"
ROOM_UPDATED = "ROOM_UPDATED"
ROOM_DELETED = "ROOM_DELETED"
KEY_CREATED = "KEY_CREATED"
KEY_UPDATED = "KEY_UPDATED"
KEY_DELETED = "KEY_DELETED"
KEY_ISSUED = "KEY_ISSUED"
KEY_RETURNED = "KEY_RETURNED"
ACCESS_DENIED = "ACCESS_DENIED"


def log_action(
    db: Session,
    user_id: int | None,
    action: str,
    entity_type: str,
    entity_id: int | None = None,
    ip_address: str | None = None,
) -> None:
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            ip_address=ip_address,
        )
    )
    db.commit()
