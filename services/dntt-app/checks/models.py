from django.db import models

from .dnrn_services import CHOICES, DEFAULT_TYPE, DNRN_SERVICES


class DocumentCheck(models.Model):
    """One document validation that DNTT made with DNRN over X-Road.

    Stores the outcome and the X-Road evidence of the exchange (message id
    and request hash), so DNTT can later prove what DNRN answered.
    """

    class Outcome(models.TextChoices):
        # Answers from DNRN
        VALID = "VALID"
        EXPIRED = "EXPIRED"
        CANCELLED = "CANCELLED"
        REVOKED = "REVOKED"
        HOLDER_MISMATCH = "HOLDER_MISMATCH"
        NOT_FOUND = "NOT_FOUND"
        INVALID_NUMBER = "INVALID_NUMBER"
        # The exchange itself failed
        XROAD_ERROR = "XROAD_ERROR"
        NETWORK_ERROR = "NETWORK_ERROR"

    document_type = models.CharField(max_length=20, choices=CHOICES, default=DEFAULT_TYPE)
    document_number = models.CharField(max_length=30, db_index=True)
    # The applicant, as sent to DNRN. Blank in checks made before this existed.
    full_name = models.CharField(max_length=200, blank=True)
    birth_date = models.DateField(null=True, blank=True)
    outcome = models.CharField(max_length=20, choices=Outcome.choices)
    valid = models.BooleanField(null=True)
    expiry_date = models.DateField(null=True, blank=True)
    reason = models.CharField(max_length=200, blank=True)

    # X-Road exchange
    request_url = models.CharField(max_length=500)
    http_status = models.PositiveSmallIntegerField(null=True)
    xroad_message_id = models.CharField(max_length=100, blank=True)
    xroad_request_hash = models.CharField(max_length=200, blank=True)
    xroad_error_type = models.CharField(max_length=200, blank=True)
    dnrn_transaction_id = models.CharField(max_length=40, blank=True)
    error_message = models.TextField(blank=True)
    request_headers = models.JSONField(default=dict)
    response_headers = models.JSONField(default=dict)
    response_body = models.JSONField(null=True)
    duration_ms = models.PositiveIntegerField(default=0)
    sent_at_ms = models.BigIntegerField(default=0)  # epoch ms when DNTT sent the request
    # Records of the exchange from ss-mtc, ss-moj and DNRN (see trace.py).
    trace = models.JSONField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.document_type} {self.document_number} {self.outcome}"

    @property
    def document(self):
        return DNRN_SERVICES[self.document_type]

    @property
    def request_body(self):
        """The JSON DNTT sends to DNRN, or None for an older check without a holder."""
        if not self.full_name or not self.birth_date:
            return None
        return {
            self.document["number_field"]: self.document_number,
            "holder": {"fullName": self.full_name, "dateOfBirth": self.birth_date.isoformat()},
        }

    @property
    def tone(self):
        """CSS tone of the outcome: ok, warn or bad."""
        if self.outcome == self.Outcome.VALID:
            return "ok"
        if self.outcome in (self.Outcome.EXPIRED, self.Outcome.NOT_FOUND):
            return "warn"
        return "bad"

    @property
    def is_exchange_error(self):
        return self.outcome in (self.Outcome.XROAD_ERROR, self.Outcome.NETWORK_ERROR)


class LicenseCheck(models.Model):
    """One application for a company transport license: what SERVE, the Tax
    Authority and DNRN answered, and the decision (see licensing.py)."""

    class Decision(models.TextChoices):
        READY = "READY", "Ready to license"
        STOPPED = "STOPPED", "Stopped"
        INCOMPLETE = "INCOMPLETE", "Not complete"

    tin = models.CharField(max_length=7, db_index=True)
    company_name = models.CharField(max_length=200, blank=True)
    full_name = models.CharField(max_length=200)  # the representative
    birth_date = models.DateField()
    card_number = models.CharField(max_length=30)
    decision = models.CharField(max_length=20, choices=Decision.choices)
    results = models.JSONField(default=list)  # one entry per institution, with its X-Road exchange
    trace = models.JSONField(null=True, blank=True)  # what the servers recorded, see trace.py
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    @property
    def tone(self):
        return {"READY": "ok", "STOPPED": "bad"}.get(self.decision, "warn")

    @property
    def summary(self):
        if self.decision == self.Decision.READY:
            return "All three institutions confirmed."
        state = "stop" if self.decision == self.Decision.STOPPED else "error"
        names = [r["institution"] for r in self.results if r["state"] == state]
        return ("Reason: " if state == "stop" else "No answer from: ") + ", ".join(names) + "."
