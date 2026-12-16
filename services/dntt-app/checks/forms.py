import re
from datetime import date

from django import forms
from django.core.exceptions import ValidationError

from .dnrn_services import CHOICES, DEFAULT_TYPE, DNRN_SERVICES


def clean_number(value):
    """Accepts '1002 3456 74' as well as '1002345674'; upper case."""
    return "".join(str(value or "").split()).upper()


def check_number(document_type, number):
    """Only the shape is checked here (allowed characters, sensible length).
    Whether the number itself is correct, including its check digit, is for
    DNRN to decide."""
    if not re.fullmatch(DNRN_SERVICES[document_type]["pattern"], number):
        raise ValidationError(f"This is not a {DNRN_SERVICES[document_type]['number_label'].lower()}.", code="format")


def clean_name(value):
    """One space between words; DNRN ignores case and accents."""
    name = " ".join(str(value or "").split())
    if not any(ch.isalpha() for ch in name):
        raise ValidationError("Enter the full name as printed on the document.", code="name")
    return name


def check_birth_date(value):
    if value > date.today():
        raise ValidationError("The date of birth is in the future.", code="future")
    return value


def check_tin(value):
    value = clean_number(value)
    if not re.fullmatch(r"[0-9]{7}", value):
        raise ValidationError("The TIN has 7 digits.", code="format")
    return value


class LicenseForm(forms.Form):
    """Application for a company transport license. Also checks the JSON of the API."""

    tin = forms.CharField(label="Company TIN", max_length=20)
    full_name = forms.CharField(label="Representative", max_length=200)
    birth_date = forms.DateField(label="Date of birth")
    card_number = forms.CharField(label="Identity card number", max_length=30)

    def clean_tin(self):
        return check_tin(self.cleaned_data["tin"])

    def clean_full_name(self):
        return clean_name(self.cleaned_data["full_name"])

    def clean_birth_date(self):
        return check_birth_date(self.cleaned_data["birth_date"])

    def clean_card_number(self):
        number = clean_number(self.cleaned_data["card_number"])
        check_number("IDENTITY_CARD", number)
        return number


class DocumentForm(forms.Form):
    document_type = forms.ChoiceField(choices=CHOICES, initial=DEFAULT_TYPE)
    document_number = forms.CharField(max_length=30)
    full_name = forms.CharField(max_length=200)
    birth_date = forms.DateField()

    def clean_full_name(self):
        return clean_name(self.cleaned_data["full_name"])

    def clean_birth_date(self):
        return check_birth_date(self.cleaned_data["birth_date"])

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
