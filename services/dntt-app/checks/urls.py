from django.urls import include, path
from django.views.generic import RedirectView
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("document-checks", views.DocumentCheckViewSet, basename="document-check")
router.register("license-checks", views.LicenseCheckViewSet, basename="license-check")

urlpatterns = [
    # Documents are validated in the portal's live demo; the API below still offers it.
    path("", RedirectView.as_view(pattern_name="license", query_string=True)),
    path("transport-license", views.license_page, name="license"),
    path("security-server-log", views.security_server_log, name="security-server-log"),
    path("api", views.api_page, name="api"),
    path("health", views.health, name="health"),
    path("api/v1/", views.api_index, name="api-index"),
    path("api/v1/security-server-log/", views.security_server_log_api, name="security-server-log-api"),
    path("api/v1/", include(router.urls)),
]
