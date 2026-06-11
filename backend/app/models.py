from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import relationship

from .database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    username = Column(String(100), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    issued_transactions = relationship(
        "KeyTransaction",
        foreign_keys="KeyTransaction.issued_by_user_id",
        back_populates="issued_by_user",
    )
    returned_transactions = relationship(
        "KeyTransaction",
        foreign_keys="KeyTransaction.returned_to_user_id",
        back_populates="returned_to_user",
    )
    audit_logs = relationship("AuditLog", back_populates="user")


class Employee(Base):
    __tablename__ = "employees"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(255), nullable=False)
    position = Column(String(255), nullable=False)
    department = Column(String(255), nullable=False)
    phone = Column(String(50), nullable=True)
    email = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    rooms_responsible_for = relationship("Room", back_populates="responsible_employee")
    key_transactions = relationship("KeyTransaction", back_populates="employee")


class Room(Base):
    __tablename__ = "rooms"

    id = Column(Integer, primary_key=True, index=True)
    building = Column(String(255), nullable=False)
    floor = Column(Integer, nullable=False)
    room_number = Column(String(50), nullable=False)
    room_name = Column(String(255), nullable=False)
    room_type = Column(String(100), nullable=False)
    security_level = Column(String(20), nullable=False)
    responsible_employee_id = Column(
        Integer,
        ForeignKey("employees.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    responsible_employee = relationship("Employee", back_populates="rooms_responsible_for")
    keys = relationship("Key", back_populates="room")


class Key(Base):
    __tablename__ = "keys"

    id = Column(Integer, primary_key=True, index=True)
    inventory_number = Column(String(100), unique=True, index=True, nullable=False)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    key_label = Column(String(255), nullable=False)
    status = Column(String(20), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    room = relationship("Room", back_populates="keys")
    transactions = relationship("KeyTransaction", back_populates="key")


class KeyTransaction(Base):
    __tablename__ = "key_transactions"

    id = Column(Integer, primary_key=True, index=True)
    key_id = Column(Integer, ForeignKey("keys.id", ondelete="CASCADE"), nullable=False, index=True)
    employee_id = Column(Integer, ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    issued_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    returned_to_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    issued_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    due_at = Column(DateTime(timezone=True), nullable=True)
    returned_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(20), nullable=False)
    comment = Column(Text, nullable=True)

    key = relationship("Key", back_populates="transactions")
    employee = relationship("Employee", back_populates="key_transactions")
    issued_by_user = relationship("User", foreign_keys=[issued_by_user_id], back_populates="issued_transactions")
    returned_to_user = relationship("User", foreign_keys=[returned_to_user_id], back_populates="returned_transactions")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action = Column(String(255), nullable=False)
    entity_type = Column(String(100), nullable=False)
    entity_id = Column(Integer, nullable=True)
    ip_address = Column(String(45), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", back_populates="audit_logs")
