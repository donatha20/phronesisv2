from django.db import migrations, models


def mark_existing_google_emails_verified(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    User.objects.exclude(google_sub__isnull=True).update(email_verified=True)


class Migration(migrations.Migration):
    dependencies = [("accounts", "0002_governanceauditevent")]

    operations = [
        migrations.AlterField(
            model_name="user",
            name="google_sub",
            field=models.CharField(blank=True, max_length=255, null=True, unique=True),
        ),
        migrations.AddField(
            model_name="user",
            name="email_verified",
            field=models.BooleanField(default=False),
        ),
        migrations.RunPython(mark_existing_google_emails_verified, migrations.RunPython.noop),
    ]
