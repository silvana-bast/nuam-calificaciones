import json

from django.contrib.auth import authenticate, login, logout
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST


@require_GET
@ensure_csrf_cookie
def csrf_token(request):
    return JsonResponse({"csrfToken": get_token(request)})


@require_GET
def auth_status(request):
    user = request.user
    return JsonResponse(
        {
            "authenticated": user.is_authenticated,
            "username": user.get_username() if user.is_authenticated else None,
        }
    )


@require_POST
def auth_login(request):
    try:
        payload = json.loads(request.body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse(
            {"error": "La solicitud no contiene JSON válido."}, status=400
        )

    if not isinstance(payload, dict):
        return JsonResponse({"error": "La solicitud no es válida."}, status=400)

    username = payload.get("username")
    password = payload.get("password")
    if not isinstance(username, str) or not isinstance(password, str):
        return JsonResponse({"error": "Ingresa tu usuario y contraseña."}, status=400)

    user = authenticate(request, username=username.strip(), password=password)
    if user is None:
        return JsonResponse(
            {"error": "Usuario o contraseña incorrectos."}, status=401
        )

    login(request, user)
    return JsonResponse(
        {"username": user.get_username(), "csrfToken": get_token(request)}
    )


@require_POST
def auth_logout(request):
    logout(request)
    return JsonResponse({"csrfToken": get_token(request)})
