from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .dnrn_services import CHOICES, DEFAULT_TYPE
from .forms import check_birth_date, check_number, clean_name, clean_number
from .hints import OUTCOME_LABELS, fix_for
from .models import DocumentCheck, LicenseCheck
from .xroad import service_id


class DocumentCheckRequestSerializer(serializers.Serializer):
    documentType = serializers.ChoiceField(choices=CHOICES, default=DEFAULT_TYPE)
    documentNumber = serializers.CharField(max_length=40)
    fullName = serializers.CharField(max_length=200)
    dateOfBirth = serializers.DateField()

    def validate_fullName(self, value):
        try:
            return clean_name(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages)

    def validate_dateOfBirth(self, value):
        try:
            return check_birth_date(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages)

    def validate_documentNumber(self, value):
        return clean_number(value)

    def validate(self, data):
        try:
            check_number(data["documentType"], data["documentNumber"])
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"documentNumber": exc.messages})
        return data


class DocumentCheckSerializer(serializers.ModelSerializer):
    documentType = serializers.CharField(source="document_type")
    documentLabel = serializers.SerializerMethodField()
    documentNumber = serializers.CharField(source="document_number")
    fullName = serializers.CharField(source="full_name")
    dateOfBirth = serializers.DateField(source="birth_date")
    expiryDate = serializers.DateField(source="expiry_date")
    checkedAt = serializers.DateTimeField(source="created_at")
    outcomeLabel = serializers.SerializerMethodField()
    xroad = serializers.SerializerMethodField()
    dnrnResponse = serializers.JSONField(source="response_body")

    class Meta:
        model = DocumentCheck
        fields = ["id", "documentType", "documentLabel", "documentNumber", "fullName", "dateOfBirth", "outcome", "outcomeLabel", "valid",
                  "expiryDate", "reason", "checkedAt", "xroad", "dnrnResponse"]

    def get_documentLabel(self, obj):
        return obj.document["label"]

    def get_outcomeLabel(self, obj):
        return OUTCOME_LABELS.get(obj.outcome, obj.outcome)

    def get_xroad(self, obj):
        return {
            "service": service_id(obj.document_type),
            "requestUrl": obj.request_url,
            "requestHeaders": obj.request_headers,
            "requestBody": obj.request_body,
            "client": obj.request_headers.get("X-Road-Client"),
            "httpStatus": obj.http_status,
            "responseHeaders": obj.response_headers,
            "messageId": obj.xroad_message_id or None,
            "requestHash": obj.xroad_request_hash or None,
            "errorType": obj.xroad_error_type or None,
            "errorMessage": obj.error_message or None,
            "dnrnTransactionId": obj.dnrn_transaction_id or None,
            "durationMs": obj.duration_ms,
            "sentAtMs": obj.sent_at_ms,
            "hint": fix_for(obj) if obj.is_exchange_error else None,
        }


class LicenseCheckSerializer(serializers.ModelSerializer):
    companyName = serializers.CharField(source="company_name")
    representative = serializers.SerializerMethodField()
    cardNumber = serializers.CharField(source="card_number")
    decisionLabel = serializers.CharField(source="get_decision_display")
    checkedAt = serializers.DateTimeField(source="created_at")

    class Meta:
        model = LicenseCheck
        fields = ["id", "tin", "companyName", "representative", "cardNumber", "decision", "decisionLabel", "tone", "summary", "results", "checkedAt"]

    def get_representative(self, obj):
        return {"fullName": obj.full_name, "dateOfBirth": obj.birth_date.isoformat()}
