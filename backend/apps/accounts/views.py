import logging
import secrets
import uuid
from urllib.parse import urlencode, urlsplit

from django.conf import settings
from django.contrib.auth import login as django_login
from django.contrib.auth import logout as django_logout
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect
from django.utils.cache import patch_cache_control
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET
from django.middleware.csrf import get_token
from django.db import transaction
from django.db.utils import DatabaseError
from django.db.models import Count, Q
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .google_oidc import (
    OAUTH_SESSION_KEY,
    GoogleLoginError,
    authorization_url,
    get_or_create_google_user,
    google_configuration_ready,
    verified_identity,
)
from apps.core.ratelimit import rate_limit

from .models import GovernanceAuditEvent, User
from .permissions import IsApprovedActiveUser, IsPlatformAdministrator
from .serializers import AccountDecisionSerializer, AdminAccountSerializer, ProfileSerializer, SessionUserSerializer

oauth_logger = logging.getLogger(__name__)


def _log_oauth_failure(category, correlation_id):
    # Log only a fixed category and random reference; never request data or exception text.
    oauth_logger.warning("google_oauth_failure category=%s correlation_id=%s", category, correlation_id)


def _no_store(response):
    patch_cache_control(response, no_store=True, private=True)
    response["Referrer-Policy"] = "no-referrer"
    return response


class AdminNoStoreMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        patch_cache_control(response, no_store=True, private=True)
        return response


@require_GET
@ensure_csrf_cookie
def csrf_token(request):
    return _no_store(JsonResponse({"csrfToken": get_token(request)}))


@require_GET
@rate_limit("google-start", per_ip=20, window=900)
def google_start(request):
    try:
        url = authorization_url(request)
    except GoogleLoginError as error:
        _log_oauth_failure(error.category, uuid.uuid4().hex)
        return _no_store(JsonResponse({"error": "Google sign-in is not configured."}, status=503))
    return _no_store(redirect(url))


def _frontend_redirect(error=None):
    base_url = settings.FRONTEND_BASE_URL
    try:
        parsed = urlsplit(base_url)
    except ValueError:
        _log_oauth_failure("frontend_redirect_configuration_invalid", uuid.uuid4().hex)
        return _no_store(HttpResponse(status=503))
    invalid = (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or parsed.path not in {"", "/"}
        or parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
        or (not settings.DEBUG and parsed.scheme != "https")
    )
    if invalid:
        _log_oauth_failure("frontend_redirect_configuration_invalid", uuid.uuid4().hex)
        return _no_store(HttpResponse(status=503))
    suffix = f"?{urlencode({'auth_error': error})}" if error else ""
    response = redirect(f"{base_url}/{suffix}")
    return _no_store(response)


@require_GET
def google_callback(request):
    correlation_id = uuid.uuid4().hex
    oauth = request.session.pop(OAUTH_SESSION_KEY, None)
    received_state = request.GET.get("state", "")
    if not isinstance(oauth, dict):
        _log_oauth_failure("oauth_session_missing", correlation_id)
        return _frontend_redirect("sign_in_failed")
    if not isinstance(oauth.get("state"), str):
        _log_oauth_failure("oauth_session_invalid", correlation_id)
        return _frontend_redirect("sign_in_failed")
    if not received_state:
        _log_oauth_failure("oauth_state_missing", correlation_id)
        return _frontend_redirect("sign_in_failed")

    if not secrets.compare_digest(oauth["state"], received_state):
        _log_oauth_failure("oauth_state_mismatch", correlation_id)
        return _frontend_redirect("sign_in_failed")

    provider_error = request.GET.get("error", "")
    if provider_error:
        provider_categories = {
            "access_denied": "provider_authorization_declined",
            "redirect_uri_mismatch": "provider_redirect_uri_mismatch",
            "invalid_request": "provider_invalid_request",
            "unauthorized_client": "provider_client_rejected",
            "unsupported_response_type": "provider_response_type_rejected",
        }
        category = provider_categories.get(provider_error, "provider_rejected_authorization")
        _log_oauth_failure(category, correlation_id)
        return _frontend_redirect("sign_in_cancelled" if provider_error == "access_denied" else "sign_in_failed")
    code = request.GET.get("code", "")
    if not code or len(code) > 4096:
        _log_oauth_failure("authorization_code_missing_or_invalid", correlation_id)
        return _frontend_redirect("sign_in_failed")
    if not isinstance(oauth.get("nonce"), str) or not oauth.get("nonce"):
        _log_oauth_failure("oauth_nonce_missing", correlation_id)
        return _frontend_redirect("sign_in_failed")
    if not isinstance(oauth.get("verifier"), str) or not oauth.get("verifier"):
        _log_oauth_failure("pkce_verifier_missing", correlation_id)
        return _frontend_redirect("sign_in_failed")

    try:
        identity = verified_identity(code, oauth["verifier"], oauth["nonce"])
    except GoogleLoginError as error:
        _log_oauth_failure(error.category, correlation_id)
        return _frontend_redirect("sign_in_failed")

    try:
        user = get_or_create_google_user(identity)
    except GoogleLoginError as error:
        _log_oauth_failure(error.category, correlation_id)
        return _frontend_redirect("sign_in_failed")
    except DatabaseError:
        _log_oauth_failure("account_database_unavailable", correlation_id)
        return _frontend_redirect("sign_in_failed")

    if user.account_status in {User.AccountStatus.REJECTED, User.AccountStatus.DISABLED} or not user.is_active:
        _log_oauth_failure("account_not_active", correlation_id)
        django_logout(request)
        request.session["account_notice"] = user.account_status
        return _frontend_redirect()

    try:
        django_login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        request.session.set_expiry(settings.SESSION_COOKIE_AGE)
    except DatabaseError:
        _log_oauth_failure("django_session_store_unavailable", correlation_id)
        return _frontend_redirect("sign_in_failed")
    oauth_logger.info("google_oauth_callback_succeeded correlation_id=%s", correlation_id)
    return _frontend_redirect()


class SessionView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        if request.user.is_authenticated:
            data = {
                "authenticated": True,
                "accountStatus": request.user.account_status,
                "user": SessionUserSerializer(request.user).data,
                "googleSignInAvailable": google_configuration_ready(),
            }
            response = Response(data)
        else:
            notice = request.session.pop("account_notice", None)
            previous_user_id = request.session.get("_auth_user_id")
            if notice is None and previous_user_id:
                disabled_status = User.objects.filter(
                    pk=previous_user_id,
                    account_status__in=(User.AccountStatus.REJECTED, User.AccountStatus.DISABLED),
                ).values_list("account_status", flat=True).first()
                if disabled_status:
                    django_logout(request._request)
                    request.session["account_notice"] = disabled_status
                    notice = disabled_status
            if notice not in {User.AccountStatus.REJECTED, User.AccountStatus.DISABLED}:
                notice = None
            response = Response({
                "authenticated": False,
                "accountStatus": notice,
                "googleSignInAvailable": google_configuration_ready(),
            })
        patch_cache_control(response, no_store=True, private=True)
        return response


class LogoutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        django_logout(request._request)
        response = Response(status=status.HTTP_204_NO_CONTENT)
        patch_cache_control(response, no_store=True, private=True)
        return response


class ProfileView(APIView):
    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        response = Response(ProfileSerializer(request.user).data)
        patch_cache_control(response, no_store=True, private=True)
        return response

    def patch(self, request):
        serializer = ProfileSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        changed = sorted(name for name, value in serializer.validated_data.items() if getattr(request.user, name) != value)
        serializer.save()
        if changed:
            GovernanceAuditEvent.objects.create(actor=request.user, action="profile_updated", target_type="user", target_id=request.user.pk, metadata={"fields": changed})
        response = Response(ProfileSerializer(request.user).data)
        patch_cache_control(response, no_store=True, private=True)
        return response


class ProfileJourneyView(APIView):
    """The signed-in member's own growth figures for the My Journey page. Counts only; no private text."""

    permission_classes = [IsApprovedActiveUser]

    def get(self, request):
        from datetime import timedelta

        from django.utils import timezone

        from apps.devotionals.models import Completion
        from apps.devotionals.services import reading_statistics
        from apps.growth.models import Goal, Milestone
        from apps.prayers.models import PrayerRequest
        from apps.sessions.models import MentorshipSession

        user = request.user
        completions = Completion.objects.filter(user=user)
        stats = reading_statistics(list(completions.values_list("completed_at", flat=True)))
        goals = Goal.objects.filter(owner=user)
        prayers = PrayerRequest.objects.filter(owner=user)
        data = {
            "member_since": user.date_joined.isoformat(),
            "devotions_last_30_days": completions.filter(completed_at__gte=timezone.now() - timedelta(days=30)).count(),
            "devotions_total": stats["totalCompletions"],
            "current_streak_days": stats["currentStreakDays"],
            "longest_streak_days": stats["longestStreakDays"],
            "active_goals": goals.filter(status=Goal.Status.ACTIVE).count(),
            "completed_goals": goals.filter(status=Goal.Status.COMPLETED).count(),
            "milestones_completed": Milestone.objects.filter(goal__owner=user, is_completed=True).count(),
            "sessions_completed": MentorshipSession.objects.filter(
                Q(assignment__mentee=user) | Q(assignment__mentor=user), status=MentorshipSession.Status.COMPLETED,
            ).count(),
            "prayers_active": prayers.filter(status=PrayerRequest.Status.ACTIVE).count(),
            "prayers_answered": prayers.filter(status=PrayerRequest.Status.ANSWERED).count(),
        }
        response = Response(data)
        patch_cache_control(response, no_store=True, private=True)
        return response


class AdminAuditLogView(AdminNoStoreMixin, APIView):
    """FR-9.2 / UC-AD02: the security audit trail, newest first. Filters: action (prefix), actor (name or email), from, to (YYYY-MM-DD)."""

    permission_classes = [IsPlatformAdministrator]
    PAGE_SIZE = 50

    def get(self, request):
        from datetime import date

        events = GovernanceAuditEvent.objects.select_related("actor")
        params = request.query_params
        if params.get("action"):
            events = events.filter(action__startswith=params["action"].strip())
        if params.get("actor"):
            term = params["actor"].strip()
            events = events.filter(Q(actor__display_name__icontains=term) | Q(actor__email__icontains=term))
        for name, lookup in (("from", "created_at__date__gte"), ("to", "created_at__date__lte")):
            if params.get(name):
                try:
                    events = events.filter(**{lookup: date.fromisoformat(params[name])})
                except ValueError:
                    return Response({"detail": f"Use YYYY-MM-DD for {name}."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            page = max(1, int(params.get("page", 1)))
        except ValueError:
            page = 1
        total = events.count()
        rows = events[(page - 1) * self.PAGE_SIZE: page * self.PAGE_SIZE]
        return Response({
            "count": total, "page": page, "has_next": page * self.PAGE_SIZE < total,
            "results": [{
                "id": str(event.pk), "created_at": event.created_at.isoformat(), "action": event.action, "target_type": event.target_type,
                "target_id": str(event.target_id), "outcome": event.outcome, "metadata": event.metadata,
                "actor": (event.actor.display_name or event.actor.email) if event.actor else "Deleted account",
            } for event in rows],
        })


class AdminAccountListView(AdminNoStoreMixin, APIView):
    permission_classes = [IsPlatformAdministrator]

    def get(self, request):
        accounts = User.objects.order_by("date_joined")
        account_status = request.query_params.get("status")
        if account_status:
            if account_status not in User.AccountStatus.values:
                return Response({"detail": "Invalid account status filter."}, status=status.HTTP_400_BAD_REQUEST)
            accounts = accounts.filter(account_status=account_status)
        response = Response(AdminAccountSerializer(accounts, many=True).data)
        patch_cache_control(response, no_store=True, private=True)
        return response


class AdminAccountDecisionView(AdminNoStoreMixin, APIView):
    permission_classes = [IsPlatformAdministrator]

    @transaction.atomic
    def post(self, request, user_id):
        serializer = AccountDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # Lock currently usable administrators in a stable order so concurrent
        # demotions/disables cannot remove the final administrator.
        list(User.objects.select_for_update().filter(
            role=User.Role.ADMINISTRATOR,
            account_status=User.AccountStatus.APPROVED,
            is_active=True,
        ).order_by("pk").values_list("pk", flat=True))
        target = get_object_or_404(User.objects.select_for_update(), pk=user_id)
        old_role, old_status = target.role, target.account_status
        new_role = serializer.validated_data["role"]
        new_status = serializer.validated_data["account_status"]
        if new_status == User.AccountStatus.APPROVED and not target.email_verified:
            return Response({"detail": "An account must verify its email before approval."}, status=status.HTTP_409_CONFLICT)
        target_remains_admin = new_role == User.Role.ADMINISTRATOR and new_status == User.AccountStatus.APPROVED
        if (old_role == User.Role.ADMINISTRATOR and old_status == User.AccountStatus.APPROVED
                and target.is_active and not target_remains_admin):
            remaining = User.objects.filter(
                role=User.Role.ADMINISTRATOR,
                account_status=User.AccountStatus.APPROVED,
                is_active=True,
            ).exclude(pk=target.pk).count()
            if remaining == 0:
                return Response({"detail": "The last active platform administrator cannot be removed."}, status=status.HTTP_409_CONFLICT)
        target.role = new_role
        target.account_status = new_status
        target.save(update_fields=["role", "account_status", "is_active", "is_staff"])
        if old_role != new_role or new_status != User.AccountStatus.APPROVED:
            from apps.growth.models import MentorAssignment
            from apps.growth.services import revoke_assignment

            assignments = MentorAssignment.objects.select_for_update().filter(
                Q(mentor=target) | Q(mentee=target),
                status=MentorAssignment.Status.ACTIVE,
            ).order_by("pk")
            for assignment in assignments:
                revoke_assignment(assignment, actor=request.user)
        GovernanceAuditEvent.objects.create(
            actor=request.user,
            action="account_updated",
            target_type="account",
            target_id=target.pk,
            metadata={"from_role": old_role, "to_role": new_role, "from_status": old_status, "to_status": new_status},
        )
        response = Response(AdminAccountSerializer(target).data)
        patch_cache_control(response, no_store=True, private=True)
        return response


class AdminOverviewView(AdminNoStoreMixin, APIView):
    permission_classes = [IsPlatformAdministrator]

    def get(self, request):
        from apps.devotionals.models import Devotional
        from apps.growth.models import MentorAssignment

        by_role = {role: 0 for role, _ in User.Role.choices}
        by_status = {status_value: 0 for status_value, _ in User.AccountStatus.choices}
        approved_counts = User.objects.filter(
            account_status=User.AccountStatus.APPROVED, is_active=True,
        ).values("role").annotate(total=Count("id"))
        for row in approved_counts:
            by_role[row["role"]] = row["total"]
        status_counts = User.objects.values("account_status").annotate(total=Count("id"))
        for row in status_counts:
            by_status[row["account_status"]] += row["total"]
        events = GovernanceAuditEvent.objects.select_related("actor").all()[:20]
        response = Response({
            "members_by_role": by_role,
            "accounts_by_status": by_status,
            "pending_approvals": by_status[User.AccountStatus.PENDING],
            "content_awaiting_review": Devotional.objects.filter(status=Devotional.Status.SUBMITTED).count(),
            "active_mentor_assignments": MentorAssignment.objects.filter(status=MentorAssignment.Status.ACTIVE).count(),
            "recent_actions": [{
                "id": str(event.pk), "actor": event.actor.display_name if event.actor_id else "Former administrator",
                "action": event.action, "target_type": event.target_type,
                "target_id": str(event.target_id), "outcome": event.outcome,
                "metadata": event.metadata, "created_at": event.created_at,
            } for event in events],
        })
        patch_cache_control(response, no_store=True, private=True)
        return response
