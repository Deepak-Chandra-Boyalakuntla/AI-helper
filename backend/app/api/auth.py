import json
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, write_audit_log
from app.core.security import create_access_token, hash_password, verify_password
from app.database.session import get_db
from app.models.auth import Role, User
from app.schemas.common import TokenResponse, UserLoginRequest, UserOut, UserRegisterRequest

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _user_to_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        phone=user.phone,
        role=user.role.name if user.role else "citizen",
        preferred_language=user.preferred_language,
        is_active=user.is_active,
        created_at=user.created_at,
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegisterRequest, request: Request, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email is already registered")

    # Public self-registration only permits citizen or volunteer roles; admin/responder must be provisioned
    safe_role_name = payload.role_name if payload.role_name in ("citizen", "volunteer") else "citizen"
    role = db.query(Role).filter(Role.name == safe_role_name).first()
    if not role:
        role = db.query(Role).first()

    user = User(
        email=payload.email.lower().strip(),
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        hashed_password=hash_password(payload.password),
        role_id=role.id,
        preferred_language=payload.preferred_language,
    )
    db.add(user)
    db.flush()
    write_audit_log(
        db,
        action="user_registered",
        resource_type="user",
        resource_id=str(user.id),
        details_json=json.dumps({"email": user.email, "role": safe_role_name}),
        user=user,
        request=request,
    )
    db.commit()
    db.refresh(user)
    user = db.query(User).options(joinedload(User.role)).filter(User.id == user.id).first()
    token = create_access_token({"sub": str(user.id), "role": user.role.name})
    return TokenResponse(access_token=token, user=_user_to_out(user))


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLoginRequest, request: Request, db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.email == payload.email.lower().strip())
        .first()
    )
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")

    write_audit_log(
        db,
        action="user_login",
        resource_type="user",
        resource_id=str(user.id),
        details_json=json.dumps({"email": user.email}),
        user=user,
        request=request,
    )
    db.commit()
    token = create_access_token({"sub": str(user.id), "role": user.role.name if user.role else "citizen"})
    return TokenResponse(access_token=token, user=_user_to_out(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return _user_to_out(current_user)
