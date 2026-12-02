from django.urls import path
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from . import views

urlpatterns = [
    path("auth/login", TokenObtainPairView.as_view(), name="auth-login"),
    path("auth/refresh", TokenRefreshView.as_view(), name="auth-refresh"),
    path("auth/me", views.auth_me, name="auth-me"),
    path("calificaciones", views.calificaciones, name="calificaciones-lista"),
    path("calificaciones/carga", views.carga_masiva, name="calificaciones-carga"),
    path("calificaciones/<int:pk>", views.detalle_calificacion, name="calificaciones-detalle"),
    path("auditoria", views.auditoria, name="auditoria"),
]