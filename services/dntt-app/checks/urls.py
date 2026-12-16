from django.urls import include, path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("document-checks", views.DocumentCheckViewSet, basename="document-check")
router.register("license-checks", views.LicenseCheckViewSet, basename="license-check")

urlpatterns = [
    path("", views.validate, name="validate"),
    path("transport-license", views.license_page, name="license"),
    path("history", views.history, name="history"),
    path("api", views.api_page, name="api"),
    path("health", views.health, name="health"),
    path("api/v1/", views.api_index, name="api-index"),
    path("api/v1/", include(router.urls)),
]
