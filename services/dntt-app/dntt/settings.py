"""DNTT information system (demo) for the X-Road workshop.

Plays the system of DNTT (Direcção Nacional dos Transportes Terrestres,
Ministry of Transport and Communications). Before issuing a driver's
license, an officer validates the applicant's documents with DNRN over
X-Road: identity card, passport and criminal record certificate.

All settings that differ between environments come from environment
variables; the defaults match compose.yaml.
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def env_bool(name, default=False):
    return os.environ.get(name, str(default)).lower() in ("1", "true", "yes", "on")


# Demo default only. Set DJANGO_SECRET_KEY outside the local workshop.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dntt-workshop-demo-key-not-for-production")
DEBUG = env_bool("DJANGO_DEBUG", False)
ALLOWED_HOSTS = os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,dntt-app").split(",")
CSRF_TRUSTED_ORIGINS = [o for o in os.environ.get("DJANGO_CSRF_TRUSTED_ORIGINS", "").split(",") if o]

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "checks",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "dntt.urls"
WSGI_APPLICATION = "dntt.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.messages.context_processors.messages",
                "checks.context_processors.ui",
            ],
        },
    },
]

DATA_DIR = Path(os.environ.get("DNTT_DATA_DIR", BASE_DIR / "data"))
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": DATA_DIR / "dntt.sqlite3",
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

SESSION_ENGINE = "django.contrib.sessions.backends.signed_cookies"
MESSAGE_STORAGE = "django.contrib.messages.storage.session.SessionStorage"

LANGUAGE_CODE = "en"
TIME_ZONE = os.environ.get("TZ", "Asia/Dili")
USE_I18N = False
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# The DNTT REST API is open in this local demo, like the rest of the
# workshop, and listens on 127.0.0.1 only. A real deployment needs
# authentication here.
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.LimitOffsetPagination",
    "PAGE_SIZE": 20,
}

# X-Road: DNTT sends every request to its own Security Server, ss-mtc.
XROAD = {
    "SECURITY_SERVER": os.environ.get("XROAD_SECURITY_SERVER", "http://ss-mtc:8080"),
    "CLIENT": os.environ.get("XROAD_CLIENT", "TEST/GOV/4321/DNTT"),
    # Subsystem of DNRN; the service code comes from the document type (checks/dnrn_services.py).
    "PROVIDER": os.environ.get("XROAD_PROVIDER", "TEST/GOV/1234/DNRN"),
    # Services of the company transport license (checks/licensing.py).
    "SERVE_SERVICE": os.environ.get("XROAD_SERVE_SERVICE", "TEST/GOV/3001/SERVE/business-registration"),
    "TAX_SERVICE": os.environ.get("XROAD_TAX_SERVICE", "TEST/GOV/3002/TaxAuthority/tax-clearance"),
    # The officer who asks, sent as X-Road-UserId. The demo has no login, so it is fixed.
    "USER_ID": os.environ.get("XROAD_USER_ID", "TL-dntt-officer-01"),
    "TIMEOUT_SECONDS": float(os.environ.get("XROAD_TIMEOUT_SECONDS", "30")),
}

# DNRN access log, read to show that the request arrived (trace.py).
DNRN_DEBUG_URL = os.environ.get("DNRN_DEBUG_URL", "http://dnrn-app:8080/debug/requests")
SERVE_DEBUG_URL = os.environ.get("SERVE_DEBUG_URL", "http://serve-app:8080/debug/requests")
# Listeners beside the Security Servers (services/wire-tap), demo only.
WIRE_MTC_URL = os.environ.get("WIRE_MTC_URL", "http://ss-mtc:9100")
WIRE_MOJ_URL = os.environ.get("WIRE_MOJ_URL", "http://ss-moj:9100")
TAX_DEBUG_URL = os.environ.get("TAX_DEBUG_URL", "http://tax-app:8080/debug/requests")

# Link in the sidebar to the DNRN register's landing page (opened by the browser).
DNRN_LANDING_URL = os.environ.get("DNRN_LANDING_URL", "http://localhost:8200")
SERVE_LANDING_URL = os.environ.get("SERVE_LANDING_URL", "http://localhost:8400")
TAX_LANDING_URL = os.environ.get("TAX_LANDING_URL", "http://localhost:8500")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}
