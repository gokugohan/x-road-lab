from django.conf import settings

from .hints import OUTCOME_LABELS


def ui(request):
    return {
        "labels": OUTCOME_LABELS,
        "nav": request.resolver_match.url_name if request.resolver_match else "",
        "dnrn_url": settings.DNRN_LANDING_URL,
        "serve_url": settings.SERVE_LANDING_URL,
        "tax_url": settings.TAX_LANDING_URL,
    }
