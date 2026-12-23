from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from hiring import api
from hiring.views import health
from rest_framework.routers import SimpleRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

router = SimpleRouter()
for prefix, view in [
    ("people", api.People),
    ("vacancies", api.Vacancies),
    ("candidates", api.Candidates),
    ("applications", api.Applications),
    ("interviews", api.Meetings),
    ("resumes", api.Files),
    ("audit", api.Events),
]:
    router.register(prefix, view)
urlpatterns = [
    path("healthz/", health),
    path("admin/", admin.site.urls),
    path("api/", include(router.urls)),
    path("api/token/", TokenObtainPairView.as_view()),
    path("api/token/refresh/", TokenRefreshView.as_view()),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema")),
]
