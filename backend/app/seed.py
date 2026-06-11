from sqlalchemy.orm import Session

from .auth import get_password_hash, verify_password
from .database import SessionLocal, init_db
from .models import Employee, Key, Room, User


USERS = [
    {"email": "admin@example.com", "username": "admin", "password": "admin123", "role": "admin"},
    {"email": "security@example.com", "username": "security", "password": "security123", "role": "security"},
    {"email": "employee@example.com", "username": "employee", "password": "employee123", "role": "employee"},
]

EMPLOYEES = [
    {
        "full_name": "Иванов Иван Иванович",
        "position": "инженер",
        "department": "технический отдел",
        "phone": None,
        "email": None,
        "is_active": True,
    },
    {
        "full_name": "Петров Петр Петрович",
        "position": "охранник",
        "department": "служба безопасности",
        "phone": None,
        "email": None,
        "is_active": True,
    },
    {
        "full_name": "Теньковская Мария Константиновна",
        "position": "заведующая складом",
        "department": "административный отдел",
        "phone": None,
        "email": None,
        "is_active": True,
    },
]

ROOMS = [
    {
        "building": "Главный корпус",
        "floor": 1,
        "room_number": "101",
        "room_name": "Кабинет службы безопасности",
        "room_type": "office",
        "security_level": "high",
        "responsible_employee_full_name": "Петров Петр Петрович",
    },
    {
        "building": "Главный корпус",
        "floor": 2,
        "room_number": "205",
        "room_name": "Серверная",
        "room_type": "server_room",
        "security_level": "high",
        "responsible_employee_full_name": "Иванов Иван Иванович",
    },
    {
        "building": "Складской корпус",
        "floor": 1,
        "room_number": "S-12",
        "room_name": "Склад оборудования",
        "room_type": "warehouse",
        "security_level": "medium",
        "responsible_employee_full_name": "Теньковская Мария Константиновна",
    },
]

KEYS = [
    {"inventory_number": "KEY-001", "room_name": "Кабинет службы безопасности", "key_label": "KEY-001", "status": "in_storage"},
    {"inventory_number": "KEY-002", "room_name": "Серверная", "key_label": "KEY-002", "status": "in_storage"},
    {"inventory_number": "KEY-003", "room_name": "Склад оборудования", "key_label": "KEY-003", "status": "in_storage"},
]


def get_or_create_user(db: Session, user_data: dict[str, str]) -> User:
    user = db.query(User).filter(User.email == user_data["email"]).first()
    if user is not None:
        # Идемпотентная сверка: если данные тестового пользователя «уплыли»
        # (например, имя/пароль были изменены), мягко восстанавливаем их.
        # Ничего не удаляем — только обновляем поля сид-аккаунта.
        changed = False
        if user.username != user_data["username"]:
            user.username = user_data["username"]
            changed = True
        if user.role != user_data["role"]:
            user.role = user_data["role"]
            changed = True
        if not user.is_active:
            user.is_active = True
            changed = True
        if not verify_password(user_data["password"], user.password_hash):
            user.password_hash = get_password_hash(user_data["password"])
            changed = True
        if changed:
            db.flush()
        return user

    user = User(
        email=user_data["email"],
        username=user_data["username"],
        password_hash=get_password_hash(user_data["password"]),
        role=user_data["role"],
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def get_or_create_employee(db: Session, employee_data: dict[str, object]) -> Employee:
    employee = db.query(Employee).filter(Employee.full_name == employee_data["full_name"]).first()
    if employee is not None:
        return employee

    employee = Employee(**employee_data)
    db.add(employee)
    db.flush()
    return employee


def get_or_create_room(db: Session, room_data: dict[str, object], responsible_employee_id: int | None) -> Room:
    room = (
        db.query(Room)
        .filter(
            Room.building == room_data["building"],
            Room.floor == room_data["floor"],
            Room.room_number == room_data["room_number"],
        )
        .first()
    )
    if room is not None:
        return room

    room = Room(
        building=room_data["building"],
        floor=room_data["floor"],
        room_number=room_data["room_number"],
        room_name=room_data["room_name"],
        room_type=room_data["room_type"],
        security_level=room_data["security_level"],
        responsible_employee_id=responsible_employee_id,
    )
    db.add(room)
    db.flush()
    return room


def get_or_create_key(db: Session, key_data: dict[str, str], room_id: int) -> Key:
    key = db.query(Key).filter(Key.inventory_number == key_data["inventory_number"]).first()
    if key is not None:
        return key

    key = Key(
        inventory_number=key_data["inventory_number"],
        room_id=room_id,
        key_label=key_data["key_label"],
        status=key_data["status"],
    )
    db.add(key)
    db.flush()
    return key


def seed_database() -> None:
    init_db()
    db = SessionLocal()
    try:
        users = {user_data["email"]: get_or_create_user(db, user_data) for user_data in USERS}
        employees = {employee_data["full_name"]: get_or_create_employee(db, employee_data) for employee_data in EMPLOYEES}

        rooms: dict[str, Room] = {}
        for room_data in ROOMS:
            responsible_employee = employees.get(room_data["responsible_employee_full_name"])
            room = get_or_create_room(db, room_data, responsible_employee.id if responsible_employee else None)
            rooms[room_data["room_name"]] = room

        for key_data in KEYS:
            room = rooms.get(key_data["room_name"])
            if room is not None:
                get_or_create_key(db, key_data, room.id)

        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
    print("Seed completed successfully.")
