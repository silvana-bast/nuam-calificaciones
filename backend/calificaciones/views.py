from django.db.models import Q
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Calificacion
from .serializers import CalificacionSerializer, UsuarioMeSerializer


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def auth_me(request):
    """GET /api/v1/auth/me -> usuario, rol y corredora del token."""
    return Response(UsuarioMeSerializer(request.user).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def listar_calificaciones(request):
    """GET /api/v1/calificaciones?ejercicio=&mercado=&instrumento=

    Un CORREDOR solo ve las calificaciones de SU corredora + las oficiales de la Bolsa.
    """
    usuario = request.user

    if usuario.es_corredor:
        # SIEMPRE se filtra por la corredora del usuario (sale del token)
        consulta = Calificacion.objects.filter(
            Q(corredor_id=usuario.corredor_id) | Q(corredor__isnull=True)
        )
    else:
        # Administrador y Auditor pueden ver todas
        consulta = Calificacion.objects.all()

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