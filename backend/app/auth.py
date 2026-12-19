from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException, Request, status

from app.config import settings
from app.models import AuthUser, utc_now_iso
from app.services.repository import DataRepository, get_repository, init_firebase_app, new_id

logger = logging.getLogger(__name__)

# Persisted local dev signing secret so dev sessions survive server restarts
def _get_dev_signing_secret() -> bytes:
    secret_file = settings.dev_data_dir / ".dev_token_secret"
    if secret_file.exists():
        return secret_file.read_bytes().strip()
    secret = secrets.token_hex(32).encode("utf-8")
    secret_file.write_bytes(secret)
    try:
        secret_file.chmod(0o600)
    except OSError:
        pass
    return secret


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt_val = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_val.encode("utf-8"), 120000)
    return f"{salt_val}${base64.b64encode(digest).decode('utf-8')}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, expected_b64 = stored_hash.split("$", 1)
        computed = hash_password(password, salt=salt)
        return hmac.compare_digest(computed, stored_hash)
    except Exception:
        return False


def create_dev_token(user: AuthUser, ttl_seconds: int = 60 * 60 * 24 * 7) -> str:
    payload = {
        "uid": user.uid,
        "email": user.email,
        "name": user.name,
        "picture": user.picture,
        "auth_mode": "local_dev",
        "exp": int(time.time()) + ttl_seconds,
    }
    raw = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("utf-8").rstrip("=")
    sig = hmac.new(_get_dev_signing_secret(), raw.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"dev.{raw}.{sig}"


def verify_dev_token(token: str) -> Optional[AuthUser]:
    if not settings.allow_dev_auth:
        return None
    parts = token.split(".")
    if len(parts) != 3 or parts[0] != "dev":
        return None
    _, raw, sig = parts
    expected = hmac.new(_get_dev_signing_secret(), raw.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        padded = raw + "=" * (-len(raw) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("utf-8")).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return AuthUser(
            uid=payload["uid"],
            email=payload["email"],
            name=payload["name"],
            picture=payload.get("picture"),
            auth_mode="local_dev",
        )
    except Exception:
        return None


def verify_firebase_token(token: str) -> Optional[AuthUser]:
    app = init_firebase_app()
    if app is None:
        return None
    try:
        from firebase_admin import auth as fb_auth

        decoded = fb_auth.verify_id_token(token, app=app)
        return AuthUser(
            uid=decoded["uid"],
            email=decoded.get("email", ""),
            name=decoded.get("name") or decoded.get("email", "User").split("@")[0],
            picture=decoded.get("picture"),
            auth_mode="firebase",
        )
    except Exception as exc:
        logger.warning("Firebase ID token verification failed: %s", exc)
        return None


def ensure_user_records(repo: DataRepository, user: AuthUser) -> Dict[str, Any]:
    profile = repo.get_doc("users", user.uid, user_id=user.uid)
    if not profile:
        profile = repo.set_doc(
            "users",
            user.uid,
            {
                "user_id": user.uid,
                "email": user.email,
                "name": user.name,
                "picture": user.picture or "",
                "role": "",
                "organization": "",
                "timezone": "UTC",
                "onboarding_completed": False,
                "auth_mode": user.auth_mode,
                "created_at": utc_now_iso(),
            },
        )
    prefs = repo.get_doc("user_preferences", user.uid, user_id=user.uid)
    if not prefs:
        repo.set_doc(
            "user_preferences",
            user.uid,
            {
                "user_id": user.uid,
                "meeting_reminders": True,
                "task_reminders": True,
                "email_digests": False,
                "auto_extract_memory": True,
                "default_meeting_duration": 30,
                "default_tone": "executive",
                "theme": "warm",
            },
        )
    return profile


def register_dev_account(repo: DataRepository, name: str, email: str, password: str) -> Dict[str, Any]:
    if not settings.allow_dev_auth:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Local development authentication is disabled in this environment.",
        )
    existing = repo.find_global_by_field("auth_accounts", "email", email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    uid = new_id("usr")
    repo.set_doc(
        "auth_accounts",
        uid,
        {
            "user_id": uid,
            "email": email,
            "name": name.strip(),
            "password_hash": hash_password(password),
        },
    )
    user = AuthUser(uid=uid, email=email, name=name.strip(), auth_mode="local_dev")
    profile = ensure_user_records(repo, user)
    token = create_dev_token(user)
    return {"token": token, "user": user.model_dump(), "profile": profile}


def login_dev_account(repo: DataRepository, email: str, password: str) -> Dict[str, Any]:
    if not settings.allow_dev_auth:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Local development authentication is disabled in this environment.",
        )
    account = repo.find_global_by_field("auth_accounts", "email", email)
    if not account or not verify_password(password, account.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    user = AuthUser(
        uid=account["user_id"],
        email=account["email"],
        name=account.get("name") or email.split("@")[0],
        auth_mode="local_dev",
    )
    profile = ensure_user_records(repo, user)
    token = create_dev_token(user)
    return {"token": token, "user": user.model_dump(), "profile": profile}


async def get_current_user(
    request: Request,
    repo: DataRepository = Depends(get_repository),
) -> AuthUser:
    auth_header = request.headers.get("Authorization", "")
    token = ""
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer token.",
        )

    user: Optional[AuthUser] = None
    if token.startswith("dev."):
        user = verify_dev_token(token)
    else:
        user = verify_firebase_token(token)

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        )

    ensure_user_records(repo, user)
    return user
