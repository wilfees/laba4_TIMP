from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import schemas
from ..audit import ROOM_CREATED, ROOM_DELETED, ROOM_UPDATED, log_action
from ..dependencies import get_db, require_roles
from ..dependencies import get_client_ip
from ..models import Employee, Key, Room, User

router = APIRouter(tags=["rooms"])


@router.get("", response_model=schemas.PaginatedResponse[schemas.RoomRead])
def list_rooms(
    building: str | None = None,
    floor: int | None = None,
    security_level: schemas.SecurityLevelType | None = None,
    search: str | None = None,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> schemas.PaginatedResponse[schemas.RoomRead]:
    query = db.query(Room)

    if building:
        query = query.filter(Room.building == building)
    if floor is not None:
        query = query.filter(Room.floor == floor)
    if security_level is not None:
        query = query.filter(Room.security_level == security_level)
    if search:
        search_term = f"%{search}%"
        query = query.filter(
            or_(
                Room.room_number.ilike(search_term),
                Room.room_name.ilike(search_term),
            )
        )

    total = query.count()
    items = query.order_by(Room.id).offset(skip).limit(limit).all()
    return schemas.PaginatedResponse[schemas.RoomRead](
        items=items,
        total=total,
        page=(skip // limit) + 1 if limit else 1,
        size=limit,
    )


@router.get("/{room_id}", response_model=schemas.RoomRead)
def get_room(
    room_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> Room:
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")
    return room


@router.post("", response_model=schemas.RoomRead, status_code=status.HTTP_201_CREATED)
def create_room(
    payload: schemas.RoomCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Room:
    if payload.responsible_employee_id is not None:
        responsible_employee = db.query(Employee).filter(Employee.id == payload.responsible_employee_id).first()
        if responsible_employee is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Responsible employee not found")

    room = Room(
        building=payload.building,
        floor=payload.floor,
        room_number=payload.room_number,
        room_name=payload.room_name,
        room_type=payload.room_type,
        security_level=payload.security_level,
        responsible_employee_id=payload.responsible_employee_id,
    )
    db.add(room)
    db.commit()
    db.refresh(room)

    log_action(
        db,
        user_id=current_user.id,
        action=ROOM_CREATED,
        entity_type="room",
        entity_id=room.id,
        ip_address=get_client_ip(request),
    )
    return room


@router.put("/{room_id}", response_model=schemas.RoomRead)
def update_room(
    room_id: int,
    payload: schemas.RoomUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Room:
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")

    update_data = payload.model_dump(exclude_unset=True)
    if "responsible_employee_id" in update_data:
        responsible_employee_id = update_data["responsible_employee_id"]
        if responsible_employee_id is not None:
            responsible_employee = db.query(Employee).filter(Employee.id == responsible_employee_id).first()
            if responsible_employee is None:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Responsible employee not found")

    for field_name, value in update_data.items():
        setattr(room, field_name, value)

    db.commit()
    db.refresh(room)

    log_action(
        db,
        user_id=current_user.id,
        action=ROOM_UPDATED,
        entity_type="room",
        entity_id=room.id,
        ip_address=get_client_ip(request),
    )
    return room


@router.delete("/{room_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_room(
    room_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Response:
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")

    linked_key = db.query(Key).filter(Key.room_id == room_id).first()
    if linked_key is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot delete room because it has linked keys")

    db.delete(room)
    db.commit()

    log_action(
        db,
        user_id=current_user.id,
        action=ROOM_DELETED,
        entity_type="room",
        entity_id=room_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
