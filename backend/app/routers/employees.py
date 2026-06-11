from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import schemas
from ..audit import EMPLOYEE_CREATED, EMPLOYEE_DELETED, EMPLOYEE_UPDATED, log_action
from ..dependencies import get_current_user, get_db, require_roles
from ..dependencies import get_client_ip
from ..models import Employee, User

router = APIRouter(tags=["employees"])


@router.get("", response_model=schemas.PaginatedResponse[schemas.EmployeeRead])
def list_employees(
    search: str | None = None,
    is_active: bool | None = None,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> schemas.PaginatedResponse[schemas.EmployeeRead]:
    query = db.query(Employee)

    if search:
        search_term = f"%{search}%"
        query = query.filter(
            or_(
                Employee.full_name.ilike(search_term),
                Employee.department.ilike(search_term),
                Employee.position.ilike(search_term),
            )
        )

    if is_active is not None:
        query = query.filter(Employee.is_active == is_active)

    total = query.count()
    items = query.order_by(Employee.id).offset(skip).limit(limit).all()
    return schemas.PaginatedResponse[schemas.EmployeeRead](
        items=items,
        total=total,
        page=(skip // limit) + 1 if limit else 1,
        size=limit,
    )


@router.get("/{employee_id}", response_model=schemas.EmployeeRead)
def get_employee(
    employee_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("security")),
) -> Employee:
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if employee is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")
    return employee


@router.post("", response_model=schemas.EmployeeRead, status_code=status.HTTP_201_CREATED)
def create_employee(
    payload: schemas.EmployeeCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Employee:
    employee = Employee(
        full_name=payload.full_name,
        position=payload.position,
        department=payload.department,
        phone=payload.phone,
        email=str(payload.email) if payload.email is not None else None,
        is_active=payload.is_active,
    )
    db.add(employee)
    db.commit()
    db.refresh(employee)

    log_action(
        db,
        user_id=current_user.id,
        action=EMPLOYEE_CREATED,
        entity_type="employee",
        entity_id=employee.id,
        ip_address=get_client_ip(request),
    )
    return employee


@router.put("/{employee_id}", response_model=schemas.EmployeeRead)
def update_employee(
    employee_id: int,
    payload: schemas.EmployeeUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Employee:
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if employee is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    update_data = payload.model_dump(exclude_unset=True)
    if "email" in update_data and update_data["email"] is not None:
        update_data["email"] = str(update_data["email"])

    for field_name, value in update_data.items():
        setattr(employee, field_name, value)

    db.commit()
    db.refresh(employee)

    log_action(
        db,
        user_id=current_user.id,
        action=EMPLOYEE_UPDATED,
        entity_type="employee",
        entity_id=employee.id,
        ip_address=get_client_ip(request),
    )
    return employee


@router.delete("/{employee_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_employee(
    employee_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> Response:
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if employee is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    db.delete(employee)
    db.commit()

    log_action(
        db,
        user_id=current_user.id,
        action=EMPLOYEE_DELETED,
        entity_type="employee",
        entity_id=employee_id,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
