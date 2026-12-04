import re

from django import forms
from django.core.exceptions import ValidationError

from .dnrn_services import CHOICES, DEFAULT_TYPE, DNRN_SERVICES


def clean_number(value):
    """Accepts '1002 3456 74' as well as '1002345674'; upper case."""
    return "".join(str(value or "").split()).upper()


def check_number(document_type, number):
    """Only the shape is checked here (allowed characters, sensible length),
    so the number cannot change the request path. Whether the number itself
    is correct, including its check digit, is for DNRN to decide."""
    if not re.fullmatch(DNRN_SERVICES[document_type]["pattern"], number):
        raise ValidationError(f"This is not a {DNRN_SERVICES[document_type]['number_label'].lower()}.", code="format")


class DocumentForm(forms.Form):
    document_type = forms.ChoiceField(choices=CHOICES, initial=DEFAULT_TYPE)
    document_number = forms.CharField(max_length=30)

    def clean_document_number(self):
        return clean_number(self.cleaned_data["document_number"])

    def clean(self):
        data = super().clean()
        if "document_type" in data and "document_number" in data:
            try:
                check_number(data["document_type"], data["document_number"])
            except ValidationError as exc:
                self.add_error("document_number", exc)
        return data
