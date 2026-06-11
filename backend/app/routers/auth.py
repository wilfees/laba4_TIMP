from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from .. import schemas
from ..audit import LOGIN_FAILED, LOGIN_SUCCESS, USER_REGISTERED, log_action
from ..auth import authenticate_user, create_token_for_user, get_password_hash, get_user_by_identifier
from ..dependencies import get_client_ip, get_current_user, get_db
from ..models import User

router = APIRouter(tags=["auth"])


def _login_and_issue_token(
	db: Session,
	identifier: str,
	password: str,
	request: Request,
) -> schemas.Token:
	user = authenticate_user(db, identifier, password)
	if user is None:
		log_action(
			db,
			user_id=None,
			action=LOGIN_FAILED,
			entity_type="user",
			entity_id=None,
			ip_address=get_client_ip(request),
		)
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Invalid authentication credentials",
			headers={"WWW-Authenticate": "Bearer"},
		)

	if not user.is_active:
		log_action(
			db,
			user_id=user.id,
			action=LOGIN_FAILED,
			entity_type="user",
			entity_id=user.id,
			ip_address=get_client_ip(request),
		)
		raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is inactive")

	token = create_token_for_user(user)
	log_action(
		db,
		user_id=user.id,
		action=LOGIN_SUCCESS,
		entity_type="user",
		entity_id=user.id,
		ip_address=get_client_ip(request),
	)
	return schemas.Token(access_token=token)


@router.post("/register", response_model=schemas.UserRead, status_code=status.HTTP_201_CREATED)
def register_user(payload: schemas.UserRegister, request: Request, db: Session = Depends(get_db)) -> User:
	existing_user = get_user_by_identifier(db, payload.username) or get_user_by_identifier(db, str(payload.email))
	if existing_user is not None:
		raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User with such email or username already exists")

	user = User(
		email=payload.email,
		username=payload.username,
		password_hash=get_password_hash(payload.password),
		role="employee",
		is_active=True,
	)
	db.add(user)
	db.commit()
	db.refresh(user)

	log_action(
		db,
		user_id=user.id,
		action=USER_REGISTERED,
		entity_type="user",
		entity_id=user.id,
		ip_address=get_client_ip(request),
	)
	return user


@router.post("/login", response_model=schemas.Token)
def login_user(payload: schemas.UserLogin, request: Request, db: Session = Depends(get_db)) -> schemas.Token:
	# JSON login for frontend: {"username": "...", "password": "..."}
	return _login_and_issue_token(db, payload.username, payload.password, request)


@router.post("/token", response_model=schemas.Token)
def login_token(
	request: Request,
	form_data: OAuth2PasswordRequestForm = Depends(),
	db: Session = Depends(get_db),
) -> schemas.Token:
	# OAuth2 form login for Swagger Authorize (username + password fields).
	return _login_and_issue_token(db, form_data.username, form_data.password, request)


@router.get("/me", response_model=schemas.UserRead)
def read_current_user(current_user: User = Depends(get_current_user)) -> User:
	return current_user
