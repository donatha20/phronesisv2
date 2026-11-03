from apps.accounts.permissions import IsApprovedActiveUser


class IsApprovedNotificationRecipient(IsApprovedActiveUser):
    """Only approved active account holders may use notification APIs."""
