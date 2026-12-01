import logging

from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Calificacion
from .serializers import CalificacionSerializer, UsuarioMeSerializer

logger = logging.getLogger(__name__)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def auth_me(request):
    """GET /api/v1/auth/me -> usuario, rol y corredora del token."""
    return Response(UsuarioMeSerializer(request.user).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def listar_calificaciones(request):
    """GET /api/v1/calificaciones?ejercicio=&mercado=&instrumento=&corredora=

    Un CORREDOR solo ve las calificaciones de SU corredora + las oficiales de la Bolsa.
    """
    usuario = request.user
    corredora_pedida = request.query_params.get("corredora")

    if usuario.es_corredor:
        # Si un corredor pide OTRA corredora: 403 (prohibido) y se registra el intento
        if corredora_pedida and corredora_pedida != str(usuario.corredor_id):
            logger.warning(
                "ACCESO_DENEGADO usuario=%s corredora_propia=%s corredora_pedida=%s",
                usuario.username, usuario.corredor_id, corredora_pedida,
            )
            return Response(
                {"error": "No tienes permiso para ver datos de otra corredora."},
                status=status.HTTP_403_FORBIDDEN,
            )
        # SIEMPRE se filtra por la corredora del usuario (sale del token)
        consulta = Calificacion.objects.filter(
            Q(corredor_id=usuario.corredor_id) | Q(corredor__isnull=True)
        )
    else:
        # Administrador y Auditor pueden ver todas, o filtrar por una corredora
        consulta = Calificacion.objects.all()
        if corredora_pedida:
            consulta = consulta.filter(
                Q(corredor_id=corredora_pedida) | Q(corredor__isnull=True)
            )

    filtros = {
        "ejercicio": "evento__ejercicio",
        "mercado": "evento__instrumento__mercado__iexact",
        "instrumento": "evento__instrumento__nemotecnico__iexact",
    }
    for parametro, campo in filtros.items():
        valor = request.query_params.get(parametro)
        if valor:
            consulta = consulta.filter(**{campo: valor})

    consulta = consulta.select_related(
        "evento__instrumento", "corredor"
    ).prefetch_related("detalles").order_by("-evento__ejercicio", "evento__secuencia")

    return Response(CalificacionSerializer(consulta, many=True).data)