from datetime import datetime
from typing import Generic, TypeVar
from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator


RoleType = Literal["admin", "security", "employee"]
KeyStatusType = Literal["in_storage", "issued", "lost", "decommissioned"]
TransactionStatusType = Literal["active", "returned", "overdue", "lost"]
SecurityLevelType = Literal["low", "medium", "high"]

T = TypeVar("T")


class APIModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Token(APIModel):
    access_token: str
    token_type: str = "bearer"


class TokenPayload(APIModel):
    sub: str | None = None
    user_id: int | None = None
    exp: int | None = None
    role: RoleType | None = None


class UserCreate(APIModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=100)
    password: str = Field(min_length=6)
    role: RoleType


class UserRegister(APIModel):
    """Public registration: role is always assigned as employee on the server."""

    email: EmailStr
    username: str = Field(min_length=3, max_length=100)
    password: str = Field(min_length=6)


class UserLogin(APIModel):
    username: str = Field(
        min_length=3,
        max_length=255,
        validation_alias=AliasChoices("username", "email"),
    )
    password: str = Field(min_length=6)


class UserRead(APIModel):
    id: int
    email: EmailStr
    username: str
    role: RoleType
    is_active: bool
    created_at: datetime


class EmployeeCreate(APIModel):
    full_name: str = Field(min_length=1, max_length=255)
    position: str = Field(min_length=1, max_length=255)
    department: str = Field(min_length=1, max_length=255)
    phone: str | None = Field(default=None, max_length=50)
    email: EmailStr | None = None
    is_active: bool = True


class EmployeeUpdate(APIModel):
    full_name: str | None = Field(default=None, max_length=255)
    position: str | None = Field(default=None, max_length=255)
    department: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=50)
    email: EmailStr | None = None
    is_active: bool | None = None


class EmployeeRead(APIModel):
    id: int
    full_name: str
    position: str
    department: str
    phone: str | None
    email: EmailStr | None
    is_active: bool
    created_at: datetime


class RoomCreate(APIModel):
    building: str = Field(min_length=1, max_length=255)
    floor: int
    room_number: str = Field(min_length=1, max_length=50)
    room_name: str = Field(min_length=1, max_length=255)
    room_type: str = Field(min_length=1, max_length=100)
    security_level: SecurityLevelType
    responsible_employee_id: int | None = None


class RoomUpdate(APIModel):
    building: str | None = Field(default=None, max_length=255)
    floor: int | None = None
    room_number: str | None = Field(default=None, max_length=50)
    room_name: str | None = Field(default=None, max_length=255)
    room_type: str | None = Field(default=None, max_length=100)
    security_level: SecurityLevelType | None = None
    responsible_employee_id: int | None = None


class RoomRead(APIModel):
    id: int
    building: str
    floor: int
    room_number: str
    room_name: str
    room_type: str
    security_level: SecurityLevelType
    responsible_employee_id: int | None


class KeyCreate(APIModel):
    inventory_number: str = Field(min_length=1, max_length=100)
    room_id: int
    key_label: str = Field(min_length=1, max_length=255)
    status: KeyStatusType = "in_storage"


class KeyUpdate(APIModel):
    inventory_number: str | None = Field(default=None, max_length=100)
    room_id: int | None = None
    key_label: str | None = Field(default=None, max_length=255)
    status: KeyStatusType | None = None


class KeyRead(APIModel):
    id: int
    inventory_number: str
    room_id: int
    key_label: str
    status: KeyStatusType
    created_at: datetime


class KeyIssueRequest(APIModel):
    employee_id: int
    due_at: datetime | None = None
    comment: str | None = None


class KeyReturnRequest(APIModel):
    comment: str | None = None


class KeyTransactionRead(APIModel):
    id: int
    key_id: int
    employee_id: int
    issued_by_user_id: int
    returned_to_user_id: int | None
    issued_at: datetime
    due_at: datetime | None
    returned_at: datetime | None
    status: TransactionStatusType
    comment: str | None


class AuditLogRead(APIModel):
    id: int
    user_id: int | None
    action: str
    entity_type: str
    entity_id: int | None
    ip_address: str | None
    created_at: datetime


class ErrorResponse(APIModel):
    detail: str
    code: str | None = None


class PaginatedResponse(APIModel, Generic[T]):
    items: list[T]
    total: int
    page: int = 1
    size: int = 20

    @field_validator("page", "size")
    @classmethod
    def ensure_positive(cls, value: int) -> int:
        if value < 1:
            raise ValueError("must be greater than zero")
        return value
