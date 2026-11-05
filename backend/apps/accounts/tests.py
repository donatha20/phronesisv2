import time
import os
import subprocess
import sys
from urllib.parse import parse_qs, urlparse
from unittest.mock import Mock, patch

import requests
from django.core import mail
from django.core import signing

from django.conf import settings
from django.core.management import call_command, CommandError
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .google_oidc import GoogleLoginError, authorization_url, exchange_code, google_configuration_ready, verified_identity
from .models import GovernanceAuditEvent, User


class GoogleOidcTests(TestCase):
    def setUp(self):
        self.google_settings = override_settings(
            DEBUG=True,
            GOOGLE_CLIENT_ID="configured-client-id",
            GOOGLE_CLIENT_SECRET="server-only-secret",
            GOOGLE_REDIRECT_URI="http://localhost:8000/api/v1/auth/google/callback/",
            GOOGLE_ALLOWED_DOMAINS={"example.org"},
            GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
            FRONTEND_BASE_URL="https://frontend.example.test",
        )
        self.google_settings.enable()

    def tearDown(self):
        self.google_settings.disable()

    def identity_claims(self, **overrides):
        claims = {
            "iss": "https://accounts.google.com",
            "aud": settings.GOOGLE_CLIENT_ID,
            "exp": int(time.time()) + 300,
            "nonce": "expected-nonce",
            "sub": "google-subject-123",
            "email": "member@example.org",
            "email_verified": True,
            "hd": "example.org",
            "name": "A Member",
        }
        claims.update(overrides)
        return claims

    @patch("apps.accounts.google_oidc.exchange_code")
    def test_verified_google_identity_uses_stable_subject_and_verified_domain(self, exchange):
        exchange.return_value = self.identity_claims()

        identity = verified_identity("opaque-code", "pkce-verifier", "expected-nonce")

        self.assertEqual(identity["google_sub"], "google-subject-123")
        self.assertEqual(identity["email"], "member@example.org")
        exchange.assert_called_once_with("opaque-code", "pkce-verifier")

    @override_settings(
        DEBUG=True,
        GOOGLE_DEV_ALLOWED_EMAILS={"preview-user@gmail.com"},
        GOOGLE_ALLOWED_DOMAINS={"example.org"},
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
    )
    @patch("apps.accounts.google_oidc.exchange_code")
    def test_local_allowlist_accepts_exact_verified_gmail_without_workspace_hd(self, exchange):
        exchange.return_value = self.identity_claims(email="Preview-User@gmail.com", hd=None)

        identity = verified_identity("opaque-code", "pkce-verifier", "expected-nonce")

        self.assertEqual(identity["email"], "preview-user@gmail.com")
        self.assertTrue(google_configuration_ready())

    @override_settings(
        DEBUG=True,
        GOOGLE_DEV_ALLOWED_EMAILS={"preview-user@gmail.com"},
        GOOGLE_ALLOWED_DOMAINS={"example.org"},
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
    )
    @patch("apps.accounts.google_oidc.exchange_code")
    def test_local_allowlist_rejects_unlisted_gmail_even_with_other_valid_workspace_hd(self, exchange):
        exchange.return_value = self.identity_claims(email="another-user@gmail.com", hd="example.org")

        with self.assertRaises(GoogleLoginError):
            verified_identity("opaque-code", "pkce-verifier", "expected-nonce")

    @override_settings(
        DEBUG=True,
        GOOGLE_DEV_ALLOWED_EMAILS={"preview-user@gmail.com"},
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
        GOOGLE_ALLOWED_DOMAINS=set(),
    )
    @patch("apps.accounts.google_oidc.exchange_code")
    def test_local_allowlist_still_requires_google_verified_email(self, exchange):
        exchange.return_value = self.identity_claims(email="preview-user@gmail.com", email_verified=False, hd=None)

        with self.assertRaises(GoogleLoginError):
            verified_identity("opaque-code", "pkce-verifier", "expected-nonce")

    @override_settings(
        DEBUG=False,
        GOOGLE_DEV_ALLOWED_EMAILS={"preview-user@gmail.com"},
        GOOGLE_ALLOWED_DOMAINS={"example.org"},
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
    )
    def test_local_email_gate_is_unavailable_when_debug_is_off(self):
        self.assertFalse(google_configuration_ready())

    def test_nonlocal_environment_rejects_development_email_allowlist_setting(self):
        backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        for debug_value in ("False", None):
            with self.subTest(debug_value=debug_value):
                env = os.environ.copy()
                # Empty values stop settings from filling these in from a developer's local .env.
                env["DJANGO_DEBUG"] = ""
                env["DJANGO_SECRET_KEY"] = "test-only-settings-validation-key"
                env["GOOGLE_DEV_ALLOWED_EMAILS"] = "preview-user@gmail.com"
                if debug_value is not None:
                    env["DJANGO_DEBUG"] = debug_value
                result = subprocess.run(
                    [sys.executable, "-c", "import config.settings"],
                    cwd=backend_dir,
                    env=env,
                    capture_output=True,
                    text=True,
                    timeout=15,
                    check=False,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("only permitted when DJANGO_DEBUG is explicitly enabled", result.stderr)

    def test_runtime_debug_defaults_off_and_fails_closed_without_secret(self):
        backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        env = os.environ.copy()
        # Empty values stop settings from filling these in from a developer's local .env.
        env["DJANGO_DEBUG"] = ""
        env["DJANGO_SECRET_KEY"] = ""
        env["GOOGLE_DEV_ALLOWED_EMAILS"] = ""
        result = subprocess.run(
            [sys.executable, "-c", "import config.settings"],
            cwd=backend_dir,
            env=env,
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is false", result.stderr)

        env["DJANGO_DEBUG"] = "True"
        result = subprocess.run(
            [sys.executable, "-c", "from config.settings import DEBUG; print(DEBUG)"],
            cwd=backend_dir,
            env=env,
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), "True")

    @patch("apps.accounts.google_oidc.exchange_code")
    def test_invalid_identity_claims_are_rejected(self, exchange):
        for claim, value in (
            ("iss", "https://attacker.example"),
            ("aud", "another-client"),
            ("exp", int(time.time()) - 1),
            ("nonce", "wrong-nonce"),
            ("email_verified", False),
            ("hd", "unapproved.org"),
        ):
            with self.subTest(claim=claim):
                exchange.return_value = self.identity_claims(**{claim: value})
                with self.assertRaises(GoogleLoginError) as raised:
                    verified_identity("opaque-code", "pkce-verifier", "expected-nonce")
                expected_category = {
                    "iss": "issuer_invalid", "aud": "audience_mismatch", "exp": "token_expired_or_invalid",
                    "nonce": "nonce_mismatch", "email_verified": "email_not_verified", "hd": "workspace_domain_not_allowed",
                }[claim]
                self.assertEqual(raised.exception.category, expected_category)

    @override_settings(
        GOOGLE_CLIENT_ID="",
        GOOGLE_CLIENT_SECRET="",
        GOOGLE_REDIRECT_URI="",
        GOOGLE_ALLOWED_DOMAINS=set(),
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
    )
    def test_missing_google_configuration_fails_closed(self):
        with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
            response = self.client.get("/api/v1/auth/google/start/")

        self.assertEqual(response.status_code, 503)
        self.assertNotIn("client_secret", response.content.decode())
        self.assertIn("category=configuration_missing_or_invalid", logs.output[0])

    @override_settings(GOOGLE_REQUIRE_WORKSPACE_DOMAIN=False, GOOGLE_ALLOWED_DOMAINS=set())
    @patch("apps.accounts.google_oidc.exchange_code")
    def test_any_verified_google_domain_is_accepted_by_default(self, exchange):
        exchange.return_value = self.identity_claims(email="member@gmail.com", hd=None)
        identity = verified_identity("opaque-code", "pkce-verifier", "expected-nonce")
        self.assertEqual(identity["email"], "member@gmail.com")

    @override_settings(GOOGLE_REQUIRE_WORKSPACE_DOMAIN=False, GOOGLE_ALLOWED_DOMAINS=set())
    @patch("apps.accounts.views.verified_identity")
    def test_google_callback_creates_approved_mentee(self, verify):
        verify.return_value = {
            "google_sub": "new-google-subject", "email": "new@gmail.com",
            "display_name": "New Member", "picture_url": "",
        }
        self.client.get("/api/v1/auth/google/start/")
        state = self.client.session["google_oidc"]["state"]
        response = self.client.get(f"/api/v1/auth/google/callback/?state={state}&code=opaque-code")
        user = User.objects.get(email="new@gmail.com")
        self.assertEqual(response.status_code, 302)
        self.assertEqual(user.role, User.Role.MENTEE)
        self.assertEqual(user.account_status, User.AccountStatus.APPROVED)
        self.assertTrue(user.email_verified)


    @patch("apps.accounts.google_oidc.requests.post")
    def test_invalid_oauth_client_credentials_get_a_safe_category(self, post):
        provider_response = Mock()
        provider_response.json.return_value = {"error": "invalid_client", "error_description": "sensitive provider detail"}
        post.return_value.raise_for_status.side_effect = requests.HTTPError(response=provider_response)

        with self.assertRaises(GoogleLoginError) as raised:
            exchange_code("never-log-this-code", "pkce-verifier")

        self.assertEqual(raised.exception.category, "oauth_client_credentials_rejected")
        self.assertNotIn("sensitive provider detail", str(raised.exception))

    @override_settings(
        DEBUG=False,
        GOOGLE_CLIENT_ID="configured-client-id",
        GOOGLE_CLIENT_SECRET="server-only-secret",
        GOOGLE_REDIRECT_URI="https://api.example.test/api/v1/auth/google/callback/",
        GOOGLE_ALLOWED_DOMAINS={"example.org"},
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
        FRONTEND_BASE_URL="http://localhost:5173",
    )
    def test_production_sign_in_fails_closed_for_non_https_frontend(self):
        self.assertFalse(google_configuration_ready())

    def test_authorization_request_has_state_nonce_and_pkce(self):
        response = self.client.get("/api/v1/auth/google/start/")

        self.assertEqual(response.status_code, 302)
        query = parse_qs(urlparse(response["Location"]).query)
        session_flow = self.client.session["google_oidc"]
        self.assertEqual(query["state"][0], session_flow["state"])
        self.assertEqual(query["nonce"][0], session_flow["nonce"])
        self.assertEqual(query["code_challenge_method"], ["S256"])
        self.assertEqual(query["hd"], ["example.org"])
        self.assertLessEqual(self.client.session.get_expiry_age(), 600)
        self.assertGreater(self.client.session.get_expiry_age(), 590)

    @patch("apps.accounts.google_oidc.id_token.verify_oauth2_token")
    @patch("apps.accounts.google_oidc.requests.post")
    def test_code_exchange_uses_google_token_verifier_with_expected_audience(self, post, verify):
        post.return_value.raise_for_status.return_value = None
        post.return_value.json.return_value = {"id_token": "opaque-id-token", "access_token": "discarded"}
        verify.return_value = {"sub": "subject"}

        claims = exchange_code("opaque-code", "pkce-verifier")

        self.assertEqual(claims, {"sub": "subject"})
        verify.assert_called_once()
        self.assertEqual(verify.call_args.kwargs["audience"], settings.GOOGLE_CLIENT_ID)
        posted_data = post.call_args.kwargs["data"]
        self.assertEqual(posted_data["code_verifier"], "pkce-verifier")
        self.assertEqual(posted_data["client_secret"], settings.GOOGLE_CLIENT_SECRET)

    @override_settings(
        DEBUG=True,
        GOOGLE_DEV_ALLOWED_EMAILS={"preview-user@gmail.com"},
        GOOGLE_ALLOWED_DOMAINS=set(),
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
    )
    @patch("apps.accounts.google_oidc.id_token.verify_oauth2_token", side_effect=ValueError("invalid signature"))
    @patch("apps.accounts.google_oidc.requests.post")
    def test_invalid_google_signature_is_rejected_without_provider_detail(self, post, _verify):
        post.return_value.raise_for_status.return_value = None
        post.return_value.json.return_value = {"id_token": "invalid-token"}

        with self.assertRaisesRegex(GoogleLoginError, "could not be completed") as raised:
            verified_identity("opaque-code", "pkce-verifier", "expected-nonce")
        self.assertEqual(raised.exception.category, "id_token_verification_failed")
        self.assertEqual(User.objects.count(), 0)

    @patch("apps.accounts.views.verified_identity")
    def test_callback_rejects_state_from_another_browser(self, verify):
        self.client.get("/api/v1/auth/google/start/")
        with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
            response = self.client.get("/api/v1/auth/google/callback/?state=wrong&code=private-code-value")

        self.assertIn("auth_error=sign_in_failed", response["Location"])
        self.assertTrue(any("category=oauth_state_mismatch" in line for line in logs.output))
        self.assertRegex(logs.output[0], r"correlation_id=[0-9a-f]{32}")
        self.assertNotIn("private-code-value", " ".join(logs.output))
        verify.assert_not_called()
        self.assertEqual(User.objects.count(), 0)

    def test_callback_logs_missing_session_and_provider_rejection_without_query_values(self):
        with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
            missing = self.client.get("/api/v1/auth/google/callback/?state=state-value&code=secret-code")
        self.assertIn("auth_error=sign_in_failed", missing["Location"])
        self.assertIn("category=oauth_session_missing", logs.output[0])
        self.assertNotIn("state-value", logs.output[0])
        self.assertNotIn("secret-code", logs.output[0])

        self.client.get("/api/v1/auth/google/start/")
        state = self.client.session["google_oidc"]["state"]
        with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
            denied = self.client.get(f"/api/v1/auth/google/callback/?state={state}&error=access_denied")
        self.assertIn("auth_error=sign_in_cancelled", denied["Location"])
        self.assertIn("category=provider_authorization_declined", logs.output[0])
        self.assertNotIn("access_denied", logs.output[0])

    def test_callback_logs_missing_code_nonce_and_pkce_verifier_categories(self):
        callback_cases = (
            ("code", "authorization_code_missing_or_invalid"),
            ("nonce", "oauth_nonce_missing"),
            ("verifier", "pkce_verifier_missing"),
        )
        for missing_key, expected_category in callback_cases:
            with self.subTest(missing_key=missing_key):
                client = APIClient()
                client.get("/api/v1/auth/google/start/")
                session = client.session
                session_flow = session["google_oidc"]
                if missing_key != "code":
                    session_flow[missing_key] = ""
                    session["google_oidc"] = session_flow
                    session.save()
                state = client.session["google_oidc"]["state"]
                query = f"state={state}" + ("" if missing_key == "code" else "&code=authorization-code")
                with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
                    response = client.get(f"/api/v1/auth/google/callback/?{query}")
                self.assertIn("auth_error=sign_in_failed", response["Location"])
                self.assertIn(f"category={expected_category}", logs.output[0])
                self.assertNotIn("authorization-code", logs.output[0])

    @patch("apps.accounts.views.verified_identity", side_effect=GoogleLoginError(category="id_token_verification_failed"))
    def test_invalid_identity_claims_cannot_create_a_session_or_account(self, verify):
        self.client.get("/api/v1/auth/google/start/")
        state = self.client.session["google_oidc"]["state"]

        with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
            response = self.client.get(f"/api/v1/auth/google/callback/?state={state}&code=opaque-code")

        self.assertIn("auth_error=sign_in_failed", response["Location"])
        self.assertIn("category=id_token_verification_failed", logs.output[0])
        self.assertEqual(User.objects.count(), 0)
        self.assertFalse(self.client.get("/api/v1/auth/session/").json()["authenticated"])
        verify.assert_called_once()

    @patch("apps.accounts.views.get_or_create_google_user", side_effect=GoogleLoginError(category="account_persistence_rejected"))
    @patch("apps.accounts.views.verified_identity")
    def test_account_persistence_failure_is_logged_safely(self, verify, _store):
        verify.return_value = {"google_sub": "private-subject", "email": "private@example.test"}
        self.client.get("/api/v1/auth/google/start/")
        state = self.client.session["google_oidc"]["state"]

        with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
            response = self.client.get(f"/api/v1/auth/google/callback/?state={state}&code=one-time-secret-code")

        self.assertIn("auth_error=sign_in_failed", response["Location"])
        self.assertIn("category=account_persistence_rejected", logs.output[0])
        self.assertNotIn("private-subject", logs.output[0])
        self.assertNotIn("private@example.test", logs.output[0])
        self.assertNotIn("one-time-secret-code", logs.output[0])

    @patch("apps.accounts.views.verified_identity")
    def test_valid_verified_identity_creates_approved_mentee_and_session(self, verify):
        verify.return_value = {
            "google_sub": "google-subject-123",
            "email": "member@example.org",
            "display_name": "A Member",
            "picture_url": "",
        }
        self.client.get("/api/v1/auth/google/start/")
        state = self.client.session["google_oidc"]["state"]

        response = self.client.get(f"/api/v1/auth/google/callback/?state={state}&code=opaque-code&next=https://attacker.example")

        self.assertEqual(response.status_code, 302)
        self.assertEqual(response["Location"], "https://frontend.example.test/")
        user = User.objects.get(google_sub="google-subject-123")
        self.assertEqual(user.account_status, User.AccountStatus.APPROVED)
        self.assertTrue(user.email_verified)
        self.assertEqual(user.role, User.Role.MENTEE)
        self.assertTrue(user.has_usable_password() is False)
        session_response = self.client.get("/api/v1/auth/session/")
        self.assertEqual(session_response.json()["accountStatus"], "approved")

    @override_settings(
        DEBUG=True,
        GOOGLE_DEV_ALLOWED_EMAILS={"preview-user@gmail.com"},
        GOOGLE_ALLOWED_DOMAINS=set(),
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
    )
    @patch("apps.accounts.google_oidc.exchange_code")
    def test_local_development_gmail_callback_creates_approved_mentee(self, exchange):
        self.client.get("/api/v1/auth/google/start/")
        flow = self.client.session["google_oidc"]
        exchange.return_value = self.identity_claims(
            nonce=flow["nonce"], email="Preview-User@gmail.com", email_verified=True, hd=None,
        )

        with self.assertLogs("apps.accounts.views", level="INFO") as logs:
            response = self.client.get(
                f"/api/v1/auth/google/callback/?state={flow['state']}&code=one-time-code",
            )

        self.assertEqual(response["Location"], "https://frontend.example.test/")
        self.assertIn("google_oauth_callback_succeeded correlation_id=", logs.output[-1])
        user = User.objects.get(email="preview-user@gmail.com")
        self.assertEqual(user.account_status, User.AccountStatus.APPROVED)
        self.assertEqual(user.role, User.Role.MENTEE)
        self.assertTrue(self.client.get("/api/v1/auth/session/").json()["authenticated"])

    @override_settings(
        DEBUG=True,
        GOOGLE_DEV_ALLOWED_EMAILS={"preview-user@gmail.com"},
        GOOGLE_ALLOWED_DOMAINS=set(),
        GOOGLE_REQUIRE_WORKSPACE_DOMAIN=True,
    )
    @patch("apps.accounts.google_oidc.exchange_code")
    def test_unlisted_gmail_callback_is_rejected_and_logged_without_email(self, exchange):
        self.client.get("/api/v1/auth/google/start/")
        flow = self.client.session["google_oidc"]
        exchange.return_value = self.identity_claims(
            nonce=flow["nonce"], email="different@gmail.com", email_verified=True, hd=None,
        )

        with self.assertLogs("apps.accounts.views", level="WARNING") as logs:
            response = self.client.get(
                f"/api/v1/auth/google/callback/?state={flow['state']}&code=one-time-code",
            )

        self.assertIn("auth_error=sign_in_failed", response["Location"])
        self.assertIn("category=development_email_not_allowed", logs.output[0])
        self.assertNotIn("different@gmail.com", logs.output[0])
        self.assertEqual(User.objects.count(), 0)

    @patch("apps.accounts.views.verified_identity")
    def test_disabled_google_account_gets_only_a_limited_status_notice(self, verify):
        User.objects.create_user(email="disabled@example.org", google_sub="google-disabled")
        disabled = User.objects.get(google_sub="google-disabled")
        disabled.account_status = User.AccountStatus.DISABLED
        disabled.save()
        verify.return_value = {
            "google_sub": "google-disabled",
            "email": "disabled@example.org",
            "display_name": "Disabled Member",
            "picture_url": "",
        }
        self.client.get("/api/v1/auth/google/start/")
        state = self.client.session["google_oidc"]["state"]

        self.client.get(f"/api/v1/auth/google/callback/?state={state}&code=opaque-code")
        state_response = self.client.get("/api/v1/auth/session/").json()

        self.assertFalse(state_response["authenticated"])
        self.assertEqual(state_response["accountStatus"], "disabled")
        self.assertNotIn("user", state_response)
        self.assertEqual(self.client.get("/api/v1/profile/").status_code, 401)


class EmailPasswordAuthenticationTests(TestCase):
    def setUp(self):
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.get("/api/v1/auth/csrf/")
        self.csrf_token = self.client.cookies["csrftoken"].value

    def post_json(self, path, data):
        return self.client.post(path, data, format="json", HTTP_X_CSRFTOKEN=self.csrf_token)

    @patch("apps.accounts.password_auth.validate_registration_email", side_effect=lambda email: email)
    @patch("apps.accounts.password_auth.send_mail")
    def test_registration_creates_approved_mentee_without_sending_email(self, send, _validate):
        password = "A long secure passphrase 2026!"
        response = self.post_json("/api/v1/auth/register/", {
            "email": "NEW@example.test", "display_name": "New Person", "role": "administrator",
            "password": password, "confirmation": password,
        })
        self.assertEqual(response.status_code, 201)
        user = User.objects.get(email="new@example.test")
        self.assertEqual(user.role, User.Role.MENTEE)
        self.assertEqual(user.account_status, User.AccountStatus.APPROVED)
        self.assertFalse(user.email_verified)
        self.assertTrue(user.has_usable_password())
        send.assert_not_called()
        self.assertEqual(user.role, User.Role.MENTEE)
        self.assertIn("no-store", response["Cache-Control"])

    def test_registration_requires_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        response = client.post("/api/v1/auth/register/", {"email": "csrf@example.test", "password": "Long secure passphrase 2026!"}, format="json")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(User.objects.count(), 0)

    @patch("apps.accounts.password_auth.validate_registration_email", side_effect=lambda email: email)
    def test_registration_rejects_password_mismatch_without_creating_account(self, _validate):
        response = self.post_json("/api/v1/auth/register/", {
            "email": "mismatch@example.test", "display_name": "Person",
            "password": "A long secure passphrase 2026!", "confirmation": "another password",
        })
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"], "The passwords do not match.")
        self.assertFalse(User.objects.filter(email="mismatch@example.test").exists())

    def test_registration_rejects_invalid_mail_domain(self):
        with patch("apps.accounts.password_auth.validate_registration_email", return_value=None):
            response = self.post_json("/api/v1/auth/register/", {
                "email": "person@missing-domain.invalid", "display_name": "Person",
                "password": "A long secure passphrase 2026!", "confirmation": "A long secure passphrase 2026!",
            })
        self.assertEqual(response.status_code, 400)
        self.assertIn("mail domain is invalid", response.json()["detail"])

    def test_approved_password_account_can_login_without_email_verification(self):
        User.objects.create_user(
            email="unverified@example.test", password="A long secure passphrase 2026!",
            email_verified=False, account_status=User.AccountStatus.APPROVED,
        )
        response = self.post_json("/api/v1/auth/login/", {
            "email": "unverified@example.test", "password": "A long secure passphrase 2026!",
        })
        self.assertEqual(response.status_code, 200)

    def test_administrator_cannot_approve_unverified_account(self):
        admin = User.objects.create_user(
            email="admin@example.test", google_sub="verified-admin", email_verified=True,
            role=User.Role.ADMINISTRATOR, account_status=User.AccountStatus.APPROVED,
        )
        target = User.objects.create_user(
            email="target@example.test", password="A long secure passphrase 2026!",
            email_verified=False, account_status=User.AccountStatus.PENDING,
        )
        self.client.force_login(admin)
        csrf = self.client.get("/api/v1/auth/csrf/")
        self.csrf_token = self.client.cookies["csrftoken"].value
        response = self.post_json(f"/api/v1/admin/accounts/{target.pk}/decision/", {
            "role": User.Role.MENTEE, "account_status": User.AccountStatus.APPROVED,
        })
        self.assertEqual(response.status_code, 409)
        self.assertEqual(User.objects.get(pk=target.pk).account_status, User.AccountStatus.PENDING)

    def test_verified_user_can_login_and_logout_with_csrf(self):
        user = User.objects.create_user(
            email="login@example.test", password="A long secure passphrase 2026!",
            email_verified=True, account_status=User.AccountStatus.APPROVED,
        )
        response = self.post_json("/api/v1/auth/login/", {"email": user.email, "password": "A long secure passphrase 2026!"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/v1/auth/session/").json()["user"]["id"], str(user.pk))
        self.client.get("/api/v1/auth/csrf/")
        self.csrf_token = self.client.cookies["csrftoken"].value
        logout = self.post_json("/api/v1/auth/logout/", {})
        self.assertEqual(logout.status_code, 204)

    def test_login_remember_me_choice_controls_browser_session_expiry(self):
        user = User.objects.create_user(
            email="short-session@example.test", password="A long secure passphrase 2026!",
            email_verified=True, account_status=User.AccountStatus.APPROVED,
        )
        response = self.post_json("/api/v1/auth/login/", {
            "email": user.email, "password": "A long secure passphrase 2026!", "remember_me": False,
        })
        self.assertEqual(response.status_code, 200)
        self.assertTrue(self.client.session.get_expire_at_browser_close())

    @patch("apps.accounts.password_auth.send_mail")
    def test_password_reset_is_generic_and_single_use(self, send):
        user = User.objects.create_user(
            email="reset@example.test", password="Old long secure passphrase 2026!", email_verified=True,
            account_status=User.AccountStatus.APPROVED,
        )
        response = self.post_json("/api/v1/auth/password/reset/", {"email": user.email})
        self.assertEqual(response.status_code, 202)
        send.assert_called_once()
        link = send.call_args.kwargs["message"].splitlines()[2]
        query = dict(part.split("=", 1) for part in link.partition("#")[2].split("&"))
        uid = query["reset_uid"]
        token = query["reset_token"]
        confirmed = self.post_json("/api/v1/auth/password/reset/confirm/", {
            "uid": uid, "token": token, "password": "Replacement secure passphrase 2026!",
        })
        self.assertEqual(confirmed.status_code, 200)
        reused = self.post_json("/api/v1/auth/password/reset/confirm/", {
            "uid": uid, "token": token, "password": "Another secure passphrase 2026!",
        })
        self.assertEqual(reused.status_code, 400)
        user.refresh_from_db()
        self.assertTrue(user.check_password("Replacement secure passphrase 2026!"))

class AccountPermissionTests(TestCase):
    def make_user(self, email="person@example.org", status=User.AccountStatus.PENDING, role=User.Role.MENTEE):
        user = User.objects.create_user(email=email, google_sub=f"sub-{email}", display_name="Person")
        user.account_status = status
        user.role = role
        user.save()
        return user

    def test_new_users_are_pending_and_password_authentication_is_unusable(self):
        user = User.objects.create_user(email="new@example.org", google_sub="new-sub")

        self.assertEqual(user.account_status, User.AccountStatus.PENDING)
        self.assertEqual(user.role, User.Role.MENTEE)
        self.assertFalse(user.has_usable_password())

    def test_pending_user_can_read_only_onboarding_status_and_sign_out(self):
        pending = self.make_user()
        client = APIClient()
        client.force_login(pending)

        self.assertEqual(client.get("/api/v1/auth/session/").json()["accountStatus"], "pending")
        self.assertEqual(client.get("/api/v1/profile/").status_code, 403)
        self.assertEqual(client.get("/api/v1/admin/accounts/").status_code, 403)
        self.assertEqual(client.post("/api/v1/auth/logout/").status_code, 204)
        self.assertEqual(client.get("/api/v1/profile/").status_code, 401)

    def test_approved_user_can_read_own_profile_but_cannot_change_privilege_fields(self):
        first = self.make_user(status=User.AccountStatus.APPROVED)
        second = self.make_user(email="other@example.org", status=User.AccountStatus.APPROVED)
        client = APIClient()
        client.force_login(first)

        response = client.get(f"/api/v1/profile/?id={second.pk}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["id"], str(first.pk))
        patched = client.patch("/api/v1/profile/", {
            "display_name": "Updated Name",
            "role": "administrator",
            "account_status": "approved",
            "google_sub": "attacker-controlled-subject",
            "is_staff": True,
            "is_superuser": True,
        }, format="json")
        first.refresh_from_db()
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(first.display_name, "Updated Name")
        self.assertEqual(first.role, User.Role.MENTEE)
        self.assertEqual(first.google_sub, "sub-person@example.org")
        self.assertFalse(first.is_staff)
        self.assertFalse(first.is_superuser)

    def test_rejected_and_disabled_users_cannot_access_protected_apis(self):
        for account_status in (User.AccountStatus.REJECTED, User.AccountStatus.DISABLED):
            with self.subTest(account_status=account_status):
                user = self.make_user(email=f"{account_status}@example.org", status=account_status)
                client = APIClient()
                client.force_login(user)
                self.assertEqual(client.get("/api/v1/profile/").status_code, 401)

    def test_existing_session_shows_limited_notice_after_administrator_disables_account(self):
        user = self.make_user(status=User.AccountStatus.APPROVED)
        client = APIClient()
        client.force_login(user)
        user.account_status = User.AccountStatus.DISABLED
        user.save()

        response = client.get("/api/v1/auth/session/")

        self.assertFalse(response.json()["authenticated"])
        self.assertEqual(response.json()["accountStatus"], "disabled")
        self.assertNotIn("user", response.json())

    def test_only_platform_administrators_can_review_and_change_accounts(self):
        administrator = self.make_user(
            email="admin@example.org",
            status=User.AccountStatus.APPROVED,
            role=User.Role.ADMINISTRATOR,
        )
        target = self.make_user()
        member = self.make_user(email="member@example.org", status=User.AccountStatus.APPROVED)

        target_client = APIClient()
        target_client.force_login(target)
        self.assertEqual(target_client.get("/api/v1/growth/mentor/mentees/").status_code, 403)

        member_client = APIClient()
        member_client.force_login(member)
        self.assertEqual(member_client.get("/api/v1/admin/accounts/").status_code, 403)
        self.assertEqual(member_client.post(
            f"/api/v1/admin/accounts/{target.pk}/decision/",
            {"role": "administrator", "account_status": "approved"},
            format="json",
        ).status_code, 403)

        admin_client = APIClient()
        admin_client.force_login(administrator)
        self.assertEqual(admin_client.get("/api/v1/admin/accounts/").status_code, 200)
        response = admin_client.post(
            f"/api/v1/admin/accounts/{target.pk}/decision/",
            {"role": "mentor", "account_status": "approved"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        target.refresh_from_db()
        self.assertEqual(target.role, User.Role.MENTOR)
        self.assertEqual(target.account_status, User.AccountStatus.APPROVED)
        self.assertEqual(target_client.get("/api/v1/growth/mentor/mentees/").status_code, 200)

    def test_last_active_administrator_cannot_be_demoted_or_disabled(self):
        from .models import GovernanceAuditEvent

        administrator = self.make_user(email="sole-admin@example.org", status=User.AccountStatus.APPROVED, role=User.Role.ADMINISTRATOR)
        client = APIClient(); client.force_login(administrator)
        for role, account_status in ((User.Role.MENTEE, User.AccountStatus.APPROVED), (User.Role.ADMINISTRATOR, User.AccountStatus.DISABLED)):
            response = client.post(f"/api/v1/admin/accounts/{administrator.pk}/decision/", {"role": role, "account_status": account_status}, format="json")
            self.assertEqual(response.status_code, 409)
        administrator.refresh_from_db()
        self.assertEqual(administrator.role, User.Role.ADMINISTRATOR)
        self.assertEqual(administrator.account_status, User.AccountStatus.APPROVED)
        self.assertFalse(GovernanceAuditEvent.objects.exists())

    def test_account_change_is_audited_and_overview_is_admin_only(self):
        from .models import GovernanceAuditEvent

        administrator = self.make_user(email="governance-admin@example.org", status=User.AccountStatus.APPROVED, role=User.Role.ADMINISTRATOR)
        target = self.make_user(email="awaiting@example.org")
        admin_client = APIClient(); admin_client.force_login(administrator)
        member_client = APIClient(); member_client.force_login(target)
        self.assertEqual(member_client.get("/api/v1/admin/overview/").status_code, 403)
        response = admin_client.get("/api/v1/admin/overview/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response.json()["pending_approvals"], 1)
        self.assertEqual(admin_client.get("/api/v1/admin/accounts/?status=bogus").status_code, 400)
        result = admin_client.post(f"/api/v1/admin/accounts/{target.pk}/decision/", {"role": "mentor", "account_status": "approved"}, format="json")
        self.assertEqual(result.status_code, 200)
        audit = GovernanceAuditEvent.objects.get()
        self.assertEqual(audit.actor, administrator)
        self.assertEqual(audit.target_id, target.pk)
        self.assertEqual(audit.action, "account_updated")
        self.assertEqual(audit.metadata["to_role"], "mentor")

    def test_role_change_revokes_existing_mentor_assignments(self):
        from apps.growth.models import MentorAssignment

        administrator = self.make_user(email="assignment-admin@example.org", status=User.AccountStatus.APPROVED, role=User.Role.ADMINISTRATOR)
        mentor = self.make_user(email="assignment-mentor@example.org", status=User.AccountStatus.APPROVED, role=User.Role.MENTOR)
        mentee = self.make_user(email="assignment-mentee@example.org", status=User.AccountStatus.APPROVED, role=User.Role.MENTEE)
        assignment = MentorAssignment.objects.create(mentor=mentor, mentee=mentee)
        client = APIClient()
        client.force_login(administrator)

        response = client.post(
            f"/api/v1/admin/accounts/{mentor.pk}/decision/",
            {"role": User.Role.MENTEE, "account_status": User.AccountStatus.APPROVED},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        assignment.refresh_from_db()
        self.assertEqual(assignment.status, MentorAssignment.Status.REVOKED)
        self.assertIsNotNone(assignment.revoked_at)
        self.assertEqual(
            client.get("/api/v1/admin/mentor-assignments/").json()["results"][0]["status"],
            MentorAssignment.Status.REVOKED,
        )

    def test_unknown_profile_identifiers_cannot_select_another_user(self):
        user = self.make_user(status=User.AccountStatus.APPROVED)
        client = APIClient()
        client.force_login(user)

        self.assertEqual(client.get(f"/api/v1/profile/{user.pk}/").status_code, 404)

    def test_provision_command_never_promotes_rejected_or_disabled_users(self):
        self.make_user(status=User.AccountStatus.DISABLED)

        with self.assertRaises(CommandError):
            call_command("provision_platform_admin", email="person@example.org")

    def test_provision_command_promotes_only_an_existing_account(self):
        account = self.make_user()

        call_command("provision_platform_admin", email="PERSON@EXAMPLE.ORG")

        account.refresh_from_db()
        self.assertEqual(account.role, User.Role.ADMINISTRATOR)
        self.assertEqual(account.account_status, User.AccountStatus.APPROVED)
        self.assertTrue(account.is_staff)

    def test_cors_is_credentialed_only_for_explicit_origins(self):
        self.assertTrue(settings.CORS_ALLOW_CREDENTIALS)
        self.assertTrue(settings.CORS_ALLOWED_ORIGINS)
        self.assertNotIn("*", settings.CORS_ALLOWED_ORIGINS)
        allowed = APIClient().get("/api/v1/auth/csrf/", HTTP_ORIGIN="http://localhost:5173")
        denied = APIClient().get("/api/v1/auth/csrf/", HTTP_ORIGIN="https://untrusted.example")
        self.assertEqual(allowed["Access-Control-Allow-Origin"], "http://localhost:5173")
        self.assertEqual(allowed["Access-Control-Allow-Credentials"], "true")
        self.assertNotIn("Access-Control-Allow-Origin", denied)

    def test_logout_requires_csrf_for_authenticated_session_and_invalidates_it(self):
        user = self.make_user(status=User.AccountStatus.APPROVED)
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(user)

        denied = client.post("/api/v1/auth/logout/")
        self.assertEqual(denied.status_code, 403)

        csrf = client.get("/api/v1/auth/csrf/").json()["csrfToken"]
        cookie = client.cookies[settings.CSRF_COOKIE_NAME]
        self.assertTrue(cookie["httponly"])
        allowed = client.post("/api/v1/auth/logout/", HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(allowed.status_code, 204)
        self.assertEqual(client.get("/api/v1/profile/").status_code, 401)


class HealthEndpointTests(TestCase):
    def test_health_remains_public_and_minimal(self):
        response = APIClient().get("/api/v1/health/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})


class ProfileJourneyTests(TestCase):
    def member(self, email, role=User.Role.MENTEE, google=True):
        user = User.objects.create_user(email=email, google_sub=f"sub-{email}" if google else None, display_name=email.split("@")[0], password=None if google else "A long secure passphrase 2026!")
        user.role = role
        user.account_status = User.AccountStatus.APPROVED
        user.save()
        return user

    def test_journey_counts_only_the_members_own_records(self):
        from datetime import timedelta

        from django.utils import timezone
        from rest_framework.test import APIClient

        from apps.devotionals.models import Completion, Devotional
        from apps.growth.models import Goal, Milestone, MentorAssignment
        from apps.prayers.models import PrayerRequest
        from apps.sessions.models import MentorshipSession

        mentee = self.member("journey@example.org")
        other = self.member("other@example.org")
        mentor = self.member("guide@example.org", role=User.Role.MENTOR)
        curator = self.member("curator@example.org", role=User.Role.CURATOR)
        today = timezone.localdate()
        for offset in (0, 1, 40):
            devotional = Devotional.objects.create(title=f"Day {offset}", publication_date=today - timedelta(days=offset), author=curator, status=Devotional.Status.PUBLISHED, body="Read.", scripture_reference="Psalm 1:1")
            completion = Completion.objects.create(user=mentee, devotional=devotional)
            Completion.objects.filter(pk=completion.pk).update(completed_at=timezone.now() - timedelta(days=offset))
        Completion.objects.create(user=other, devotional=Devotional.objects.first())
        goal = Goal.objects.create(owner=mentee, title="Study", life_sphere="academia_career")
        Goal.objects.create(owner=mentee, title="Done", life_sphere="academia_career", status=Goal.Status.COMPLETED)
        Goal.objects.create(owner=other, title="Not mine", life_sphere="academia_career")
        Milestone.objects.create(goal=goal, title="Step", is_completed=True, completed_at=timezone.now())
        assignment = MentorAssignment.objects.create(mentor=mentor, mentee=mentee)
        MentorshipSession.objects.create(assignment=assignment, start_at=timezone.now() - timedelta(days=2), format="online", status=MentorshipSession.Status.COMPLETED)
        PrayerRequest.objects.create(owner=mentee, title="Help", body="Private detail", status=PrayerRequest.Status.ACTIVE)
        PrayerRequest.objects.create(owner=mentee, title="Thanks", body="Answered", status=PrayerRequest.Status.ANSWERED)

        client = APIClient()
        client.force_login(mentee)
        response = client.get("/api/v1/profile/journey/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["devotions_last_30_days"], 2)
        self.assertEqual(data["devotions_total"], 3)
        self.assertEqual(data["current_streak_days"], 2)
        self.assertEqual((data["active_goals"], data["completed_goals"], data["milestones_completed"]), (1, 1, 1))
        self.assertEqual(data["sessions_completed"], 1)
        self.assertEqual((data["prayers_active"], data["prayers_answered"]), (1, 1))
        self.assertNotIn("Private detail", response.content.decode())
        self.assertEqual(response["Cache-Control"], "no-store, private")
        client.force_login(mentor)
        self.assertEqual(client.get("/api/v1/profile/journey/").json()["sessions_completed"], 1)

    def test_profile_reports_sign_in_methods(self):
        from rest_framework.test import APIClient

        client = APIClient()
        client.force_login(self.member("google@example.org"))
        self.assertEqual((lambda d: (d["google_linked"], d["has_password"]))(client.get("/api/v1/profile/").json()), (True, False))
        client.force_login(self.member("password@example.org", google=False))
        self.assertEqual((lambda d: (d["google_linked"], d["has_password"]))(client.get("/api/v1/profile/").json()), (False, True))
        client.logout()
        self.assertIn(client.get("/api/v1/profile/journey/").status_code, {401, 403})


class SecurityAuditTests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient

        self.admin = User.objects.create_user(email="audit-admin@example.org", google_sub="audit-admin", display_name="Grace", role="administrator", account_status="approved")
        self.member = User.objects.create_user(email="audit-member@example.org", google_sub="audit-member", display_name="Daniel", role="mentee", account_status="approved")
        self.client = APIClient()

    def test_audit_records_cannot_be_changed_or_deleted(self):
        from .models import AuditLogImmutable

        event = GovernanceAuditEvent.objects.create(actor=self.admin, action="account_approved", target_type="user", target_id=self.member.pk)
        event.action = "rewritten"
        with self.assertRaises(AuditLogImmutable):
            event.save()
        with self.assertRaises(AuditLogImmutable):
            event.delete()
        with self.assertRaises(AuditLogImmutable):
            GovernanceAuditEvent.objects.filter(pk=event.pk).update(action="rewritten")
        with self.assertRaises(AuditLogImmutable):
            GovernanceAuditEvent.objects.all().delete()
        self.assertEqual(GovernanceAuditEvent.objects.get(pk=event.pk).action, "account_approved")

    def test_deleting_an_account_keeps_its_audit_trail_anonymised(self):
        departing = User.objects.create_user(email="leaving@example.org", google_sub="leaving", display_name="Leaving", role="mentee", account_status="approved")
        event = GovernanceAuditEvent.objects.create(actor=departing, action="profile_updated", target_type="user", target_id=departing.pk)
        departing.delete()
        self.assertIsNone(GovernanceAuditEvent.objects.get(pk=event.pk).actor)

    def test_profile_updates_are_audited_with_field_names_only(self):
        self.client.force_login(self.member)
        self.client.patch("/api/v1/profile/", {"display_name": "Daniel M."}, format="json")
        event = GovernanceAuditEvent.objects.get(action="profile_updated")
        self.assertEqual(event.metadata, {"fields": ["display_name"]})
        self.client.patch("/api/v1/profile/", {"display_name": "Daniel M."}, format="json")
        self.assertEqual(GovernanceAuditEvent.objects.filter(action="profile_updated").count(), 1)

    def test_administrators_search_the_audit_log(self):
        GovernanceAuditEvent.objects.create(actor=self.admin, action="drive_export", target_type="user", target_id=self.member.pk, metadata={"kind": "growth_plan"})
        GovernanceAuditEvent.objects.create(actor=self.member, action="google_workspace_connected", target_type="user", target_id=self.member.pk)
        self.client.force_login(self.member)
        self.assertEqual(self.client.get("/api/v1/admin/audit/").status_code, 403)
        self.client.force_login(self.admin)
        everything = self.client.get("/api/v1/admin/audit/").json()
        self.assertEqual(everything["count"], 2)
        self.assertEqual([row["action"] for row in self.client.get("/api/v1/admin/audit/?action=drive").json()["results"]], ["drive_export"])
        self.assertEqual([row["actor"] for row in self.client.get("/api/v1/admin/audit/?actor=daniel").json()["results"]], ["Daniel"])
        self.assertEqual(self.client.get("/api/v1/admin/audit/?from=2999-01-01").json()["count"], 0)
        self.assertEqual(self.client.get("/api/v1/admin/audit/?from=not-a-date").status_code, 400)

    def test_activity_reads_as_plain_sentences(self):
        GovernanceAuditEvent.objects.create(actor=self.admin, action="account_updated", target_type="account", target_id=self.member.pk,
                                            metadata={"from_role": "mentee", "to_role": "mentor", "from_status": "approved", "to_status": "approved"})
        GovernanceAuditEvent.objects.create(actor=self.admin, action="mentor_assignment_created", target_type="assignment", target_id=self.member.pk,
                                            metadata={"mentor_id": str(self.admin.pk), "mentee_id": str(self.member.pk)})
        self.client.force_login(self.admin)
        rows = self.client.get("/api/v1/admin/audit/").json()["results"]
        admin_name = self.admin.display_name or self.admin.email
        self.assertEqual(rows[1]["summary"], f"{admin_name} changed Daniel’s role to Mentor")
        self.assertEqual(rows[0]["summary"], f"{admin_name} paired Daniel with mentor {admin_name}")
        self.assertEqual(rows[0]["kind"], "assignment")

    def test_dashboard_shows_only_the_five_latest_important_or_failed_events(self):
        for _ in range(3):
            GovernanceAuditEvent.objects.create(actor=self.member, action="profile_updated", target_type="user", target_id=self.member.pk)
        for _ in range(6):
            GovernanceAuditEvent.objects.create(actor=self.admin, action="mentor_profile_verified", target_type="mentor_profile", target_id=self.member.pk, metadata={"mentor_id": str(self.member.pk)})
        GovernanceAuditEvent.objects.create(actor=self.member, action="drive_export", target_type="user", target_id=self.member.pk, outcome="failed")
        self.client.force_login(self.admin)
        recent = self.client.get("/api/v1/admin/overview/").json()["recent_actions"]
        self.assertEqual(len(recent), 5)
        # Rows created in the same instant tie on time, so check membership rather than position.
        self.assertIn("failed", [row["outcome"] for row in recent])
        self.assertNotIn("profile_updated", [row["action"] for row in recent])
        self.assertTrue(any("verified mentor Daniel" in row["summary"] for row in recent))

    def test_google_summary_counts_scopes_without_identities(self):
        from apps.integrations import google
        from apps.integrations.models import GoogleConnection

        GoogleConnection.objects.create(user=self.member, google_sub="g-1", google_email="secret@example.org", scopes=[google.SERVICES["calendar"], google.SERVICES["drive"]], refresh_token="r")
        self.client.force_login(self.admin)
        data = self.client.get("/api/v1/admin/security/google/").json()
        self.assertEqual((data["connected_members"], data["by_service"]), (1, {"calendar": 1, "drive": 1}))
        self.assertNotIn("secret@example.org", str(data))
