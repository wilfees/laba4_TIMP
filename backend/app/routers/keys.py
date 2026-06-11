from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status as http_status
from sqlalchemy.orm import Session

from .. import schemas
from ..audit import KEY_CREATED, KEY_DELETED, KEY_ISSUED, KEY_RETURNED, KEY_UPDATED, log_action
from ..dependencies import get_db, require_roles
from ..dependencies import get_client_ip
from ..models import Employee, Key, KeyTransaction, Room, User

router = APIRouter(tags=["keys"])


@router.get("", response_model=schemas.PaginatedResponse[schemas.KeyRead])
def list_keys(
    status: schemas.KeyStatusType | None = None,
    room_id: int | None = None,
    inventory_number: str | None = None,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> schemas.PaginatedResponse[schemas.KeyRead]:
    query = db.query(Key)

    if status is not None:
        query = query.filter(Key.status == status)
    if room_id is not None:
        query = query.filter(Key.room_id == room_id)
    if inventory_number:
        query = query.filter(Key.inventory_number == inventory_number)

    total = query.count()
    items = query.order_by(Key.id).offset(skip).limit(limit).all()
    return schemas.PaginatedResponse[schemas.KeyRead](
        items=items,
        total=total,
        page=(skip // limit) + 1 if limit else 1,
        size=limit,
    )


@router.get("/{key_id}", response_model=schemas.KeyRead)
def get_key(
    key_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> Key:
    key = db.query(Key).filter(Key.id == key_id).first()
    if key is None:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail="Key not found")
    return key


@router.post("", response_model=schemas.KeyRead, status_code=http_status.HTTP_201_CREATED)
def create_key(
    payload: schemas.KeyCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Key:
    existing_key = db.query(Key).filter(Key.inventory_number == payload.inventory_number).first()
    if existing_key is not None:
        raise HTTPException(status_code=http_status.HTTP_409_CONFLICT, detail="Inventory number already exists")

    room = db.query(Room).filter(Room.id == payload.room_id).first()
    if room is None:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail="Room not found")

    # Новый ключ всегда создаётся «на хранении». Статус "issued" может появиться
    # только через POST /keys/{id}/issue (с созданием KeyTransaction). Любой status
    # из запроса при создании игнорируется.
    key = Key(
        inventory_number=payload.inventory_number,
        room_id=payload.room_id,
        key_label=payload.key_label,
        status="in_storage",
    )
    db.add(key)
    db.commit()
    db.refresh(key)

    log_action(
        db,
        user_id=current_user.id,
        action=KEY_CREATED,
        entity_type="key",
        entity_id=key.id,
        ip_address=get_client_ip(request),
    )
    return key


@router.put("/{key_id}", response_model=schemas.KeyRead)
def update_key(
    key_id: int,
    payload: schemas.KeyUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Key:
    key = db.query(Key).filter(Key.id == key_id).first()
    if key is None:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail="Key not found")

    update_data = payload.model_dump(exclude_unset=True)

    # Статус "issued" нельзя выставить вручную — только через /issue (с KeyTransaction).
    if update_data.get("status") == "issued":
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="Status 'issued' can only be set by issuing the key via /keys/{id}/issue",
        )

    if "inventory_number" in update_data:
        inventory_number = update_data["inventory_number"]
        if inventory_number is not None:
            existing_key = db.query(Key).filter(Key.inventory_number == inventory_number, Key.id != key_id).first()
            if existing_key is not None:
                raise HTTPException(status_code=http_status.HTTP_409_CONFLICT, detail="Inventory number already exists")

    if "room_id" in update_data:
        room_id = update_data["room_id"]
        if room_id is not None:
            room = db.query(Room).filter(Room.id == room_id).first()
            if room is None:
                raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail="Room not found")

    for field_name, value in update_data.items():
        setattr(key, field_name, value)

    db.commit()
    db.refresh(key)

    log_action(
        db,
        user_id=current_user.id,
        action=KEY_UPDATED,
        entity_type="key",
        entity_id=key.id,
        ip_address=get_client_ip(request),
    )
    return key


@router.delete("/{key_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_key(
    key_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Response:
    key = db.query(Key).filter(Key.id == key_id).first()
    if key is None:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail="Key not found")

    if key.status == "issued":
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail="Cannot delete a key that is currently issued")

    db.delete(key)
    db.commit()

    log_action(
        db,
        user_id=current_user.id,
        action=KEY_DELETED,
        entity_type="key",
        entity_id=key_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=http_status.HTTP_204_NO_CONTENT)


@router.post("/{key_id}/issue", response_model=schemas.KeyTransactionRead, status_code=http_status.HTTP_201_CREATED)
def issue_key(
    key_id: int,
    payload: schemas.KeyIssueRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> KeyTransaction:
    key = db.query(Key).filter(Key.id == key_id).first()
    if key is None:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail="Key not found")

    employee = db.query(Employee).filter(Employee.id == payload.employee_id).first()
    if employee is None or not employee.is_active:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail="Employee not found or inactive")

    if key.status != "in_storage":
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail="Key is not available for issue")

    active_transaction = db.query(KeyTransaction).filter(KeyTransaction.key_id == key_id, KeyTransaction.status == "active").first()
    if active_transaction is not None:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail="Key is not available for issue")

    transaction = KeyTransaction(
        key_id=key.id,
        employee_id=employee.id,
        issued_by_user_id=current_user.id,
        issued_at=datetime.now(timezone.utc),
        due_at=payload.due_at,
        status="active",
        comment=payload.comment,
    )
    key.status = "issued"

    db.add(transaction)
    db.commit()
    db.refresh(transaction)

    log_action(
        db,
        user_id=current_user.id,
        action=KEY_ISSUED,
        entity_type="key_transaction",
        entity_id=transaction.id,
        ip_address=get_client_ip(request),
    )
    return transaction


@router.post("/{key_id}/return", response_model=schemas.KeyTransactionRead)
def return_key(
    key_id: int,
    payload: schemas.KeyReturnRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> KeyTransaction:
    key = db.query(Key).filter(Key.id == key_id).first()
    if key is None:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail="Key not found")

    transaction = (
        db.query(KeyTransaction)
        .filter(KeyTransaction.key_id == key_id, KeyTransaction.status == "active")
        .order_by(KeyTransaction.id.desc())
        .first()
    )
    if transaction is None:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail="No active transaction for this key")

    transaction.returned_at = datetime.now(timezone.utc)
    transaction.returned_to_user_id = current_user.id
    transaction.status = "returned"
    if payload.comment is not None:
        if transaction.comment:
            transaction.comment = f"{transaction.comment}\n{payload.comment}"
        else:
            transaction.comment = payload.comment

    key.status = "in_storage"
    db.commit()
    db.refresh(transaction)

    log_action(
        db,
        user_id=current_user.id,
        action=KEY_RETURNED,
        entity_type="key_transaction",
        entity_id=transaction.id,
        ip_address=get_client_ip(request),
    )
    return transaction
