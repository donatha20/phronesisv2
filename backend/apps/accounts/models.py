import uuid

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email, google_sub=None, display_name="", password=None, **extra_fields):
        if not email:
            raise ValueError("An email address is required.")
        user = self.model(
            email=self.normalize_email(email).casefold(),
            google_sub=google_sub,
            display_name=display_name,
            **extra_fields,
        )
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_user(self, email, google_sub=None, display_name="", password=None, **extra_fields):
        extra_fields.setdefault("role", User.Role.MENTEE)
        extra_fields.setdefault("account_status", User.AccountStatus.PENDING)
        extra_fields.setdefault("email_verified", google_sub is not None)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        return self._create_user(email, google_sub, display_name, password, **extra_fields)

    def create_superuser(self, email, google_sub=None, display_name="", password=None, **extra_fields):
        extra_fields.setdefault("role", User.Role.ADMINISTRATOR)
        extra_fields.setdefault("account_status", User.AccountStatus.APPROVED)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("email_verified", True)
        if (
            not extra_fields["is_staff"]
            or not extra_fields["is_superuser"]
            or extra_fields["role"] != User.Role.ADMINISTRATOR
            or extra_fields["account_status"] != User.AccountStatus.APPROVED
        ):
            raise ValueError("A superuser must be an approved platform administrator with staff access.")
        return self._create_user(email, google_sub, display_name, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        MENTEE = "mentee", "Mentee"
        MENTOR = "mentor", "Mentor"
        CURATOR = "curator", "Curator"
        ADMINISTRATOR = "administrator", "Administrator"

    class AccountStatus(models.TextChoices):
        PENDING = "pending", "Pending approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        DISABLED = "disabled", "Disabled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    google_sub = models.CharField(max_length=255, unique=True, null=True, blank=True)
    email = models.EmailField(max_length=254, unique=True)
    email_verified = models.BooleanField(default=False)
    display_name = models.CharField(max_length=255, blank=True)
    picture_url = models.URLField(max_length=2048, blank=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.MENTEE)
    account_status = models.CharField(max_length=20, choices=AccountStatus.choices, default=AccountStatus.PENDING)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(auto_now_add=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    class Meta:
        ordering = ["email"]

    def save(self, *args, **kwargs):
        self.email = self.email.strip().casefold()
        self.is_active = self.account_status in {self.AccountStatus.PENDING, self.AccountStatus.APPROVED}
        self.is_staff = self.role == self.Role.ADMINISTRATOR and self.account_status == self.AccountStatus.APPROVED
        super().save(*args, **kwargs)

    def __str__(self):
        return self.email


class AuditLogImmutable(Exception):
    """Raised when code tries to change or remove a security audit record (FR-9.2)."""


class AppendOnlyQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise AuditLogImmutable("Security audit records cannot be changed.")

    def delete(self):
        raise AuditLogImmutable("Security audit records cannot be deleted.")


class GovernanceAuditEvent(models.Model):
    """Append-only, metadata-only security audit log: access changes, exports, profile updates and administration.

    The application refuses edits and deletes, and on PostgreSQL a trigger does too. The only permitted change is
    the database clearing ``actor`` when that account is deleted.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(User, null=True, on_delete=models.SET_NULL, related_name="governance_actions")
    action = models.CharField(max_length=48)
    target_type = models.CharField(max_length=32)
    target_id = models.UUIDField()
    outcome = models.CharField(max_length=24, default="success")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = AppendOnlyQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["created_at", "action"], name="gov_audit_date_action_idx")]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise AuditLogImmutable("Security audit records cannot be changed.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise AuditLogImmutable("Security audit records cannot be deleted.")
