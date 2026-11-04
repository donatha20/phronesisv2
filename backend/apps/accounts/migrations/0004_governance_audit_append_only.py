"""Make the security audit log append-only in PostgreSQL (FR-9.2).

Deletes are refused, and updates are refused unless the only change is ``actor_id`` becoming NULL, which happens
when the acting account is deleted. Other databases rely on the application-level guard in the model.
"""
from django.db import migrations

CREATE = """
CREATE OR REPLACE FUNCTION accounts_governance_audit_append_only() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Security audit records are append-only and cannot be deleted.';
    END IF;
    IF (to_jsonb(NEW) - 'actor_id') IS DISTINCT FROM (to_jsonb(OLD) - 'actor_id')
       OR (NEW.actor_id IS NOT NULL AND NEW.actor_id IS DISTINCT FROM OLD.actor_id) THEN
        RAISE EXCEPTION 'Security audit records are append-only and cannot be changed.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER accounts_governance_audit_append_only
BEFORE UPDATE OR DELETE ON accounts_governanceauditevent
FOR EACH ROW EXECUTE FUNCTION accounts_governance_audit_append_only();
"""

DROP = """
DROP TRIGGER IF EXISTS accounts_governance_audit_append_only ON accounts_governanceauditevent;
DROP FUNCTION IF EXISTS accounts_governance_audit_append_only();
"""


def forward(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(CREATE)


def backward(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(DROP)


class Migration(migrations.Migration):
    dependencies = [("accounts", "0003_password_registration")]

    operations = [migrations.RunPython(forward, backward)]
