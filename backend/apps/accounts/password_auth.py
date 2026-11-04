import json
import logging
import uuid
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import authenticate, login as django_login
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.contrib.auth.password_validation import validate_password
from django.core import signing
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST
from django.views.decorators.debug import sensitive_post_parameters
from email_validator import EmailNotValidError, validate_email as validate_email_address

from apps.core.ratelimit import rate_limit

from .models import User

VERIFY_EMAIL_SALT = "phronesis.accounts.verify-email"
VERIFY_EMAIL_MAX_AGE = 60 * 60 * 24
password_reset_token_generator = PasswordResetTokenGenerator()
email_logger = logging.getLogger(__name__)


def _log_email_failure(kind):
    # Fixed category only: no address, token, message, or provider exception.
    email_logger.warning("account_email_delivery_failure kind=%s", kind)


def _response(payload, status=200):
    response = JsonResponse(payload, status=status)
    response["Cache-Control"] = "private, no-store"
    response["Referrer-Policy"] = "no-referrer"
    return response


def _json_body(request):
    if request.content_type != "application/json":
        return None
    try:
        payload = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return payload if isinstance(payload, dict) else None


def _send_verification(user):
    token = signing.dumps(str(user.pk), salt=VERIFY_EMAIL_SALT)
    link = f"{settings.FRONTEND_BASE_URL}/#{urlencode({'verify_email': token})}"
    send_mail(
        subject="Verify your Phronesis email",
        message=f"Use this link within 24 hours to verify your email and activate your mentee account:\n\n{link}",
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )


def validate_registration_email(email):
    """Return a normalized address only when its syntax and mail domain validate."""
    try:
        return validate_email_address(email, check_deliverability=True).normalized
    except EmailNotValidError:
        return None


def _send_password_reset(user):
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = password_reset_token_generator.make_token(user)
    link = f"{settings.FRONTEND_BASE_URL}/#{urlencode({'reset_uid': uid, 'reset_token': token})}"
    send_mail(
        subject="Reset your Phronesis password",
        message=f"Use this link to choose a new password:\n\n{link}\n\nIf you did not request this, you can ignore this email.",
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )


@csrf_protect
@sensitive_post_parameters("password")
@require_POST
@rate_limit("register", per_ip=5, window=3600)
def register(request):
    data = _json_body(request)
    if data is None:
        return _response({"detail": "Invalid request."}, 400)
    email = data.get("email")
    display_name = data.get("display_name", "")
    password = data.get("password")
    confirmation = data.get("confirmation")
    if not isinstance(email, str) or len(email) > 254:
        return _response({"detail": "Enter a valid email address."}, 400)
    email = email.strip().casefold()
    email = validate_registration_email(email)
    if not email:
        return _response({"detail": "This email address or its mail domain is invalid. Check it and try again."}, 400)
    if not isinstance(display_name, str) or not display_name.strip() or len(display_name) > 255:
        return _response({"detail": "Enter your full name (255 characters or fewer)."}, 400)
    if not isinstance(password, str):
        return _response({"detail": "Enter a password."}, 400)
    if password != confirmation:
        return _response({"detail": "The passwords do not match."}, 400)

    if User.objects.filter(email=email).exists():
        return _response({"detail": "An account with this email may already exist. Try signing in or resetting your password."}, 409)

    user = User(email=email, display_name=display_name.strip())
    try:
        validate_password(password, user)
    except ValidationError as error:
        return _response({"detail": " ".join(error.messages)}, 400)

    try:
        with transaction.atomic():
            user = User.objects.create_user(
                email=email,
                display_name=display_name.strip(),
                password=password,
                role=User.Role.MENTEE,
                account_status=User.AccountStatus.APPROVED,
                email_verified=False,
            )
    except IntegrityError:
        return _response({"detail": "An account with this email may already exist. Try signing in or resetting your password."}, 409)
    return _response({"detail": "Account created. You can sign in now."}, 201)


@csrf_protect
@sensitive_post_parameters("password")
@require_POST
@rate_limit("login", per_ip=10, per_email=5, window=900)
def password_login(request):
    data = _json_body(request)
    if data is None:
        return _response({"detail": "Invalid request."}, 400)
    email = data.get("email")
    password = data.get("password")
    if not isinstance(email, str) or not isinstance(password, str):
        return _response({"detail": "Email or password is incorrect."}, 400)
    remember_me = data.get("remember_me", True)
    if not isinstance(remember_me, bool):
        return _response({"detail": "Invalid request."}, 400)
    user = authenticate(request, email=email.strip().casefold(), password=password)
    if user is None:
        return _response({"detail": "Email or password is incorrect, or this account is unavailable."}, 400)
    django_login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    request.session.set_expiry(settings.SESSION_COOKIE_AGE if remember_me else 0)
    return _response({
        "authenticated": True,
        "accountStatus": user.account_status,
        "detail": "Signed in.",
    })


@csrf_protect
@sensitive_post_parameters("password")
@require_POST
@rate_limit("verify", per_ip=10, window=3600)
def verify_email(request):
    data = _json_body(request)
    token = data.get("token") if data else None
    password = data.get("password") if data else None
    confirmation = data.get("confirmation") if data else None
    if not isinstance(token, str) or len(token) > 512:
        return _response({"detail": "This verification link is invalid or expired."}, 400)
    if not isinstance(password, str):
        return _response({"detail": "Choose a password to finish setting up your account."}, 400)
    if password != confirmation:
        return _response({"detail": "The passwords do not match."}, 400)
    try:
        user_id = signing.loads(token, salt=VERIFY_EMAIL_SALT, max_age=VERIFY_EMAIL_MAX_AGE)
        user = User.objects.get(pk=uuid.UUID(user_id), google_sub__isnull=True)
    except (signing.BadSignature, signing.SignatureExpired, ValueError, User.DoesNotExist):
        return _response({"detail": "This verification link is invalid or expired."}, 400)
    if user.account_status in {User.AccountStatus.REJECTED, User.AccountStatus.DISABLED}:
        return _response({"detail": "This account is unavailable."}, 403)
    if user.email_verified:
        return _response({"detail": "This verification link has already been used."}, 400)
    try:
        validate_password(password, user)
    except ValidationError as error:
        return _response({"detail": " ".join(error.messages)}, 400)
    user.set_password(password)
    if not user.email_verified:
        user.email_verified = True
        if user.role == User.Role.MENTEE and user.account_status == User.AccountStatus.PENDING:
            user.account_status = User.AccountStatus.APPROVED
        user.save(update_fields=("password", "email_verified", "account_status", "is_active", "is_staff"))
    django_login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    request.session.set_expiry(settings.SESSION_COOKIE_AGE)
    return _response({"detail": "Email verified.", "authenticated": True, "accountStatus": user.account_status})


@csrf_protect
@require_POST
@rate_limit("reset", per_ip=5, per_email=3, window=3600)
def request_password_reset(request):
    data = _json_body(request)
    email = data.get("email") if data else None
    if isinstance(email, str) and len(email) <= 254:
        user = User.objects.filter(
            email=email.strip().casefold(),
            account_status=User.AccountStatus.APPROVED, is_active=True,
        ).first()
        if user and user.has_usable_password():
            try:
                _send_password_reset(user)
            except Exception:
                _log_email_failure("password_reset")
                return _response({"detail": "If the account is eligible, password reset instructions will be sent."}, 202)
    return _response({"detail": "If the account is eligible, password reset instructions will be sent."}, 202)


@csrf_protect
@sensitive_post_parameters("password")
@require_POST
@rate_limit("reset-confirm", per_ip=10, window=3600)
def confirm_password_reset(request):
    data = _json_body(request)
    uid, token, password = (data or {}).get("uid"), (data or {}).get("token"), (data or {}).get("password")
    if not all(isinstance(value, str) for value in (uid, token, password)):
        return _response({"detail": "This reset link is invalid or expired."}, 400)
    try:
        user = User.objects.get(pk=force_str(urlsafe_base64_decode(uid)))
    except (ValueError, TypeError, User.DoesNotExist):
        return _response({"detail": "This reset link is invalid or expired."}, 400)
    if not password_reset_token_generator.check_token(user, token):
        return _response({"detail": "This reset link is invalid or expired."}, 400)
    try:
        validate_password(password, user)
    except ValidationError as error:
        return _response({"detail": " ".join(error.messages)}, 400)
    user.set_password(password)
    user.save(update_fields=("password",))
    return _response({"detail": "Password updated. You can now sign in."})
