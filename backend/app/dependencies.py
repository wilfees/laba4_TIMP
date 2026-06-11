from collections.abc import Callable, Generator

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from .config import settings
from .database import SessionLocal
from .models import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.api_prefix}/auth/token")


def get_db() -> Generator[Session, None, None]:
	db = SessionLocal()
	try:
		yield db
	finally:
		db.close()


def get_client_ip(request: Request | None) -> str | None:
	if request is None:
		return None
	x_forwarded_for = request.headers.get("x-forwarded-for")
	if x_forwarded_for:
		return x_forwarded_for.split(",")[0].strip()
	if request.client is None:
		return None
	return request.client.host


def decode_token(token: str) -> dict[str, object]:
	try:
		payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
	except JWTError as exc:
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Invalid authentication credentials",
			headers={"WWW-Authenticate": "Bearer"},
		) from exc
	if not isinstance(payload, dict):
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Invalid authentication credentials",
			headers={"WWW-Authenticate": "Bearer"},
		)
	return payload


def get_current_user(
	token: str = Depends(oauth2_scheme),
	db: Session = Depends(get_db),
) -> User:
	payload = decode_token(token)
	user_id = payload.get("user_id")
	username = payload.get("sub")

	user: User | None = None
	if isinstance(user_id, int):
		user = db.query(User).filter(User.id == user_id).first()
	elif isinstance(user_id, str) and user_id.isdigit():
		user = db.query(User).filter(User.id == int(user_id)).first()

	if user is None and isinstance(username, str) and username:
		user = db.query(User).filter(User.username == username).first()

	if user is None:
		raise HTTPException(
			status_code=status.HTTP_401_UNAUTHORIZED,
			detail="Invalid authentication credentials",
			headers={"WWW-Authenticate": "Bearer"},
		)

	if not user.is_active:
		raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is inactive")

	return user


def require_roles(*allowed_roles: str) -> Callable:
	def dependency(current_user: User = Depends(get_current_user)) -> User:
		if current_user.role == "admin":
			return current_user
		if current_user.role not in allowed_roles:
			raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enough permissions")
		return current_user

	return dependency
