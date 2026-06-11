# Users CRUD is not implemented in lab v1.
# Admin and security accounts are created via seed.py.
# Public registration always creates role=employee.

from fastapi import APIRouter

router = APIRouter(tags=["users"])
