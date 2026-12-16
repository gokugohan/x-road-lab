from pathlib import Path

from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_http_methods
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.response import Response

from . import trace as trace_mod
from . import wire as wire_mod
from .dnrn_services import DEFAULT_TYPE, DNRN_SERVICES
from .endpoints import ENDPOINTS
from .forms import DocumentForm, LicenseForm
from .hints import fix_for
from .licensing import SAMPLES, check_license
from .models import DocumentCheck, LicenseCheck
from .serializers import DocumentCheckRequestSerializer, DocumentCheckSerializer, LicenseCheckSerializer
from .xroad import service_id, validate_document


# Source code shown on the API page. Only these files are read.
APP_DIR = Path(__file__).resolve().parent
SOURCES = [
    ("xroad.py", "X-Road client: the request DNTT sends to ss-mtc"),
    ("licensing.py", "Company transport license: SERVE, Tax Authority and DNRN"),
    ("views.py", "REST API and pages (Django REST framework)"),
    ("serializers.py", "Request and response JSON of the API"),
    ("dnrn_services.py", "The DNRN services DNTT calls: service codes and paths"),
    ("trace.py", "Reads the records of ss-mtc, ss-moj and DNRN"),
    ("urls.py", "URL routes"),
]


def _sources():
    return [{"file": f"checks/{name}", "summary": summary,
             "lines": (APP_DIR / name).read_text(encoding="utf-8").splitlines()}
            for name, summary in SOURCES]


def _documents():
    """Document types for the page: labels, test numbers and X-Road service."""
    return {key: {**doc, "service": service_id(key)} for key, doc in DNRN_SERVICES.items()}


@require_http_methods(["GET", "POST"])
def validate(request):
    """Validate page: the form and the result of the last check."""
    if request.method == "POST":
        form = DocumentForm(request.POST)
        if form.is_valid():
            data = form.cleaned_data
            check = validate_document(data["document_type"], data["document_number"],
                                      data["full_name"], data["birth_date"])
            # Post/redirect/get, so a page reload does not send the request again.
            return redirect(f"{reverse('validate')}?check={check.pk}")
    else:
        form = DocumentForm()

    check = None
    if request.GET.get("check", "").isdigit():
        check = get_object_or_404(DocumentCheck, pk=int(request.GET["check"]))

    if form.is_bound:
        doc_type = form.data.get("document_type") if form.data.get("document_type") in DNRN_SERVICES else DEFAULT_TYPE
        number = form.data.get("document_number", "")
        full_name, birth_date = form.data.get("full_name", ""), form.data.get("birth_date", "")
    elif check:
        doc_type, number = check.document_type, check.document_number
        full_name, birth_date = check.full_name, check.birth_date.isoformat() if check.birth_date else ""
    else:
        doc_type = request.GET.get("type") if request.GET.get("type") in DNRN_SERVICES else DEFAULT_TYPE
        number = full_name = birth_date = ""

    return render(request, "checks/validate.html", {
        "form": form,
        "check": check,
        "check_data": DocumentCheckSerializer(check).data if check else None,
        "fix": fix_for(check) if check else None,
        "documents": _documents(),
        "doc_type": doc_type,
        "doc": DNRN_SERVICES[doc_type],
        "number": number,
        "full_name": full_name,
        "birth_date": birth_date,
    })


@require_http_methods(["GET", "POST"])
def license_page(request):
    """Company transport license: the form and the answers of the three institutions."""
    check = None
    if request.method == "POST":
        form = LicenseForm(request.POST)
        if form.is_valid():
            return redirect(f"{reverse('license')}?check={check_license(form.cleaned_data).pk}")
    elif request.GET.get("check", "").isdigit():
        check = get_object_or_404(LicenseCheck, pk=int(request.GET["check"]))
        form = LicenseForm(initial={"tin": check.tin, "full_name": check.full_name,
                                    "birth_date": check.birth_date.isoformat(), "card_number": check.card_number})
    else:
        form = LicenseForm()
    return render(request, "checks/license.html", {
        "fields": [{"name": f.name, "label": f.label, "value": f.value() or "", "errors": f.errors,
                    "type": "date" if f.name == "birth_date" else "text"} for f in form],
        "samples": SAMPLES,
        "check": check,
        "check_data": LicenseCheckSerializer(check).data if check else None,
        "history": LicenseCheck.objects.all()[:10],
    })


def history(request):
    return render(request, "checks/history.html", {"history": DocumentCheck.objects.all()[:50]})


def api_page(request):
    return render(request, "checks/api.html", {
        "base_url": request.build_absolute_uri("/api/v1/"),
        "origin": request.build_absolute_uri("/").rstrip("/"),
        "endpoints": ENDPOINTS,
        "sources": _sources(),
    })


@api_view(["GET"])
def api_index(request):
    """List of the DNTT API endpoints."""
    origin = request.build_absolute_uri("/").rstrip("/")
    return Response({
        "app": "DNTT document validation",
        "baseUrl": origin + "/api/v1/",
        "documentTypes": {key: service_id(key) for key in DNRN_SERVICES},
        "endpoints": [{**e, "url": origin + e["path"]} for e in ENDPOINTS],
    })


def health(request):
    return JsonResponse({"status": "UP"})


class DocumentCheckViewSet(mixins.CreateModelMixin, mixins.ListModelMixin,
                           mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Document checks made by DNTT with DNRN over X-Road.

    POST {"documentType": "PASSPORT", "documentNumber": "P1000017",
    "fullName": "...", "dateOfBirth": "YYYY-MM-DD"} validates a document and its
    holder now and stores the result. GET lists earlier checks, newest first.
    """

    queryset = DocumentCheck.objects.all()
    serializer_class = DocumentCheckSerializer

    def get_serializer_class(self):
        if self.action == "create":
            return DocumentCheckRequestSerializer
        return DocumentCheckSerializer

    def create(self, request, *args, **kwargs):
        req = DocumentCheckRequestSerializer(data=request.data)
        req.is_valid(raise_exception=True)
        data = req.validated_data
        check = validate_document(data["documentType"], data["documentNumber"],
                                  data["fullName"], data["dateOfBirth"])
        code = status.HTTP_502_BAD_GATEWAY if check.is_exchange_error else status.HTTP_201_CREATED
        return Response(DocumentCheckSerializer(check).data, status=code)

    @action(detail=True, methods=["get"])
    def trace(self, request, pk=None):
        """What ss-mtc, ss-moj and DNRN recorded about this check. Records
        arrive a few seconds after the exchange: ask again until complete."""
        return Response(trace_mod.collect(self.get_object()))


class LicenseCheckViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Applications for a company transport license.

    POST {"tin": "1000011", "representative": {"fullName": "...", "dateOfBirth":
    "YYYY-MM-DD"}, "cardNumber": "..."} asks SERVE, the Tax Authority and DNRN.
    """

    queryset = LicenseCheck.objects.all()
    serializer_class = LicenseCheckSerializer

    def create(self, request):
        data = request.data if isinstance(request.data, dict) else {}
        person = data.get("representative") if isinstance(data.get("representative"), dict) else {}
        form = LicenseForm({"tin": data.get("tin"), "full_name": person.get("fullName"),
                            "birth_date": person.get("dateOfBirth"), "card_number": data.get("cardNumber")})
        if not form.is_valid():
            names = {"full_name": "representative.fullName", "birth_date": "representative.dateOfBirth", "card_number": "cardNumber"}
            return Response({names.get(k, k): v for k, v in form.errors.items()}, status=status.HTTP_400_BAD_REQUEST)
        return Response(LicenseCheckSerializer(check_license(form.cleaned_data)).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"])
    def trace(self, request, pk=None):
        """What ss-mtc, ss-moj and each institution recorded about the three
        messages. Ask again until complete."""
        return Response(trace_mod.collect_license(self.get_object()))

    @action(detail=True, methods=["get"])
    def wire(self, request, pk=None):
        """The bytes of the three messages on the network: readable inside each
        ministry, encrypted between them. Kept for ten minutes."""
        return Response(wire_mod.collect(self.get_object()))
