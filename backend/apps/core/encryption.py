"""Field-level AES-256-GCM encryption for private member text.

Keys come from ``FIELD_ENCRYPTION_KEYS``: comma-separated ``key_id:base64key`` pairs, each key 32 bytes.
The first pair encrypts; every listed key can decrypt, which lets keys be rotated without downtime.
Stored values look like ``enc:v1:<key_id>:<base64(nonce + ciphertext + tag)>``. The field identity is
bound as associated data, so a ciphertext copied into another column fails to decrypt.
"""
import base64
import os
from functools import lru_cache

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import models

PREFIX = "enc:v1:"
NONCE_BYTES = 12


class DecryptionError(Exception):
    pass


@lru_cache(maxsize=1)
def _keyring():
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    raw = settings.FIELD_ENCRYPTION_KEYS
    keys = {}
    order = []
    for entry in [item.strip() for item in raw.split(",") if item.strip()]:
        key_id, _, encoded = entry.partition(":")
        if not key_id or not encoded or ":" in key_id or not key_id.isalnum():
            raise ImproperlyConfigured("FIELD_ENCRYPTION_KEYS entries must look like key_id:base64key with an alphanumeric key_id.")
        try:
            key = base64.b64decode(encoded, validate=True)
        except ValueError as exc:
            raise ImproperlyConfigured(f"FIELD_ENCRYPTION_KEYS key {key_id!r} is not valid base64.") from exc
        if len(key) != 32:
            raise ImproperlyConfigured(f"FIELD_ENCRYPTION_KEYS key {key_id!r} must decode to 32 bytes for AES-256.")
        if key_id in keys:
            raise ImproperlyConfigured(f"FIELD_ENCRYPTION_KEYS lists key {key_id!r} twice.")
        keys[key_id] = AESGCM(key)
        order.append(key_id)
    if not order:
        raise ImproperlyConfigured("FIELD_ENCRYPTION_KEYS must contain at least one key.")
    return order[0], keys, tuple(order)


def reset_keyring():
    """Forget cached keys, e.g. after settings change in tests."""
    _keyring.cache_clear()


def key_status():
    active, _, order = _keyring()
    return {"active_key_id": active, "key_ids": list(order), "development_key": settings.FIELD_ENCRYPTION_USING_DEVELOPMENT_KEY}


def is_encrypted(value):
    return isinstance(value, str) and value.startswith(PREFIX)


def encrypt(plaintext, *, context):
    active, keys, _ = _keyring()
    nonce = os.urandom(NONCE_BYTES)
    sealed = keys[active].encrypt(nonce, plaintext.encode("utf-8"), context.encode("utf-8"))
    return f"{PREFIX}{active}:{base64.b64encode(nonce + sealed).decode('ascii')}"


def decrypt(stored, *, context):
    from cryptography.exceptions import InvalidTag

    _, keys, _ = _keyring()
    key_id, _, payload = stored[len(PREFIX):].partition(":")
    if key_id not in keys:
        raise DecryptionError(f"Encryption key {key_id!r} is not configured.")
    try:
        blob = base64.b64decode(payload, validate=True)
        return keys[key_id].decrypt(blob[:NONCE_BYTES], blob[NONCE_BYTES:], context.encode("utf-8")).decode("utf-8")
    except (ValueError, InvalidTag) as exc:
        raise DecryptionError("Stored value could not be decrypted with the configured keys.") from exc


def key_id_of(stored):
    return stored[len(PREFIX):].partition(":")[0] if is_encrypted(stored) else None


class EncryptedTextField(models.TextField):
    """A TextField stored encrypted. Plaintext legacy values are read as-is and encrypted on the next save.

    Encrypted columns cannot be searched or filtered by content; only use this for text the server never queries.
    """

    def contribute_to_class(self, cls, name, *args, **kwargs):
        super().contribute_to_class(cls, name, *args, **kwargs)
        self.encryption_context = f"{cls._meta.app_label}.{cls._meta.object_name}.{name}"

    def from_db_value(self, value, expression, connection):
        if is_encrypted(value):
            return decrypt(value, context=self.encryption_context)
        return value

    def get_prep_value(self, value):
        value = super().get_prep_value(value)
        if value is None or value == "" or is_encrypted(value):
            return value
        return encrypt(value, context=self.encryption_context)


def encrypted_fields():
    """Every (model, field) pair using EncryptedTextField, for rotation and status checks."""
    from django.apps import apps

    return [(model, field) for model in apps.get_models() for field in model._meta.concrete_fields if isinstance(field, EncryptedTextField)]


def encrypt_existing_rows(model, field_names):
    """Re-write values through the encrypted fields. Plaintext becomes ciphertext; ciphertext moves to the active key.

    Uses update() so auto-updated timestamps are left untouched.
    """
    count = 0
    for row in model.objects.only("pk", *field_names).iterator():
        model.objects.filter(pk=row.pk).update(**{name: getattr(row, name) for name in field_names})
        count += 1
    return count


def migration_encrypt(app_label, model_name, field_names):
    """RunPython pair: encrypt existing rows forward, write plaintext back on reverse."""

    def forward(apps, schema_editor):
        encrypt_existing_rows(apps.get_model(app_label, model_name), field_names)

    def backward(apps, schema_editor):
        model = apps.get_model(app_label, model_name)
        table = schema_editor.quote_name(model._meta.db_table)
        columns = ", ".join(f"{schema_editor.quote_name(model._meta.get_field(name).column)} = %s" for name in field_names)
        with schema_editor.connection.cursor() as cursor:
            for row in model.objects.only("pk", *field_names).iterator():
                cursor.execute(f"UPDATE {table} SET {columns} WHERE {schema_editor.quote_name(model._meta.pk.column)} = %s", [getattr(row, name) for name in field_names] + [row.pk])

    return forward, backward


def encryption_report():
    """Per encrypted column: plaintext rows left, rows on the active key, rows on older keys. Never returns values."""
    from django.db import connection

    active = _keyring()[0]
    report = []
    for model, field in encrypted_fields():
        table = connection.ops.quote_name(model._meta.db_table)
        column = connection.ops.quote_name(field.column)
        with connection.cursor() as cursor:
            cursor.execute(
                f"SELECT COUNT(*), SUM(CASE WHEN {column} LIKE %s THEN 1 ELSE 0 END), SUM(CASE WHEN {column} LIKE %s THEN 1 ELSE 0 END) "
                f"FROM {table} WHERE {column} IS NOT NULL AND {column} <> ''",
                [f"{PREFIX}%", f"{PREFIX}{active}:%"],
            )
            total, encrypted, on_active = (value or 0 for value in cursor.fetchone())
        report.append({"field": field.encryption_context, "plaintext_rows": total - encrypted, "active_key_rows": on_active, "older_key_rows": encrypted - on_active})
    return report
