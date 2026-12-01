import logging

from django.db import transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .calculo import ErrorCalculo, calcular
from .models import Calificacion, DetalleColumna, EventoCapital, RegistroAuditoria
from .serializers import CalificacionSerializer, UsuarioMeSerializer

logger = logging.getLogger(__name__)

MSG_OTRA_CORREDORA = "No tienes permiso para ver datos de otra corredora."


# ---------------------------------------------------------------- utilidades

def _auditar(usuario, accion, calificacion=None, detalle=None):
    RegistroAuditoria.objects.create(
        usuario=usuario, accion=accion, calificacion=calificacion, detalle=detalle or {}
    )


def _acceso_denegado(request, motivo, calificacion=None, **datos):
    """Log + registro de auditoría ACCESO_DENEGADO + respuesta 403."""
    usuario = request.user
    logger.warning(
        "ACCESO_DENEGADO usuario=%s corredora_propia=%s motivo=%s datos=%s",
        usuario.username, usuario.corredor_id, motivo, datos,
    )
    _auditar(
        usuario,
        RegistroAuditoria.ACCESO_DENEGADO,
        calificacion,
        {"motivo": motivo, "metodo": request.method, "ruta": request.path,
         "corredoraPropia": usuario.corredor_id, **datos},
    )
    return Response({"error": motivo}, status=status.HTTP_403_FORBIDDEN)


def _foto_detalles(calificacion):
    """Snapshot {col8: {monto, factor}} para auditoría."""
    return {
        f"col{d.columna}": {"monto": str(d.monto), "factor": str(d.factor)}
        for d in calificacion.detalles.all().order_by("columna")
    }


def _guardar_detalles(calificacion, resultado):
    calificacion.detalles.all().delete()
    DetalleColumna.objects.bulk_create([
        DetalleColumna(calificacion=calificacion, columna=col, monto=v["monto"], factor=v["factor"])
        for col, v in resultado.items()
    ])


def _calcular_desde_body(data, secuencia):
    return calcular(secuencia, montos=data.get("montos"), factores=data.get("factores"))


def _respuesta(calificacion, codigo):
    calificacion = (
        Calificacion.objects.select_related("evento__instrumento", "corredor")
        .prefetch_related("detalles").get(pk=calificacion.pk)
    )
    return Response(CalificacionSerializer(calificacion).data, status=codigo)


# ---------------------------------------------------------------- endpoints

@api_view(["GET"])
@permission_classes([IsAuthenticated])
def auth_me(request):
    """GET /api/v1/auth/me -> usuario, rol y corredora del token."""
    return Response(UsuarioMeSerializer(request.user).data)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def calificaciones(request):
    if request.method == "POST":
        return crear_o_actualizar_calificacion(request)
    return listar_calificaciones(request)


def listar_calificaciones(request):
    """GET /api/v1/calificaciones?ejercicio=&mercado=&instrumento=&corredora=

    Un CORREDOR solo ve las calificaciones de SU corredora + las oficiales de la Bolsa.
    """
    usuario = request.user
    corredora_pedida = request.query_params.get("corredora")

    if usuario.es_corredor:
        # Si un corredor pide OTRA corredora: 403 (prohibido) y se registra el intento
        if corredora_pedida and corredora_pedida != str(usuario.corredor_id):
            return _acceso_denegado(request, MSG_OTRA_CORREDORA, corredoraPedida=corredora_pedida)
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


def crear_o_actualizar_calificacion(request):
    """POST /api/v1/calificaciones  (solo CORREDOR)

    Body: {"evento": <id>, "montos": {"8": "52277.4310", ...}}  o  {"evento": <id>, "factores": {...}}
    Crea (201) o, si ya existe para (evento, corredora del token), actualiza (200).
    """
    usuario = request.user
    if not usuario.es_corredor or usuario.corredor_id is None:
        return _acceso_denegado(request, "Solo un corredor puede ingresar calificaciones.")

    evento_id = request.data.get("evento")
    try:
        evento = EventoCapital.objects.get(pk=int(evento_id))
    except (TypeError, ValueError, EventoCapital.DoesNotExist):
        return Response({"error": "Evento de capital no encontrado"}, status=status.HTTP_400_BAD_REQUEST)

    try:
        resultado = _calcular_desde_body(request.data, evento.secuencia)
    except ErrorCalculo as e:
        return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)

    with transaction.atomic():
        existente = (
            Calificacion.objects.select_for_update()
            .filter(evento=evento, corredor_id=usuario.corredor_id).first()
        )
        if existente:
            anterior = _foto_detalles(existente)
            existente.origen = Calificacion.ORIGEN_MANUAL
            existente.save()
            _guardar_detalles(existente, resultado)
            _auditar(usuario, RegistroAuditoria.MODIFICAR, existente,
                     {"anterior": anterior, "nuevo": _foto_detalles(existente)})
            calificacion, codigo = existente, status.HTTP_200_OK
        else:
            calificacion = Calificacion.objects.create(
                evento=evento,
                corredor_id=usuario.corredor_id,
                origen=Calificacion.ORIGEN_MANUAL,
                creado_por=usuario,
                calificacion_oficial=Calificacion.objects.filter(
                    evento=evento, corredor__isnull=True).first(),
            )
            _guardar_detalles(calificacion, resultado)
            _auditar(usuario, RegistroAuditoria.CREAR, calificacion,
                     {"anterior": None, "nuevo": _foto_detalles(calificacion)})
            codigo = status.HTTP_201_CREATED

    return _respuesta(calificacion, codigo)


@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsAuthenticated])
def detalle_calificacion(request, pk):
    """GET/PUT/DELETE /api/v1/calificaciones/<id>"""
    usuario = request.user
    calificacion = Calificacion.objects.filter(pk=pk).first()
    if calificacion is None:
        return Response({"error": "Calificación no encontrada"}, status=status.HTTP_404_NOT_FOUND)

    # Lectura: corredor ve las suyas + oficiales; admin/auditor ven todo.
    if usuario.es_corredor and not (
        calificacion.es_oficial or calificacion.corredor_id == usuario.corredor_id
    ):
        return _acceso_denegado(request, MSG_OTRA_CORREDORA, calificacion,
                                calificacionId=calificacion.pk,
                                corredoraPedida=calificacion.corredor_id)

    if request.method == "GET":
        return _respuesta(calificacion, status.HTTP_200_OK)

    # Escritura: solo un CORREDOR sobre registros propios (nunca oficiales).
    if not usuario.es_corredor or calificacion.corredor_id != usuario.corredor_id:
        return _acceso_denegado(request, "Solo puedes modificar o eliminar calificaciones propias.",
                                calificacion, calificacionId=calificacion.pk)

    if request.method == "PUT":
        try:
            resultado = _calcular_desde_body(request.data, calificacion.evento.secuencia)
        except ErrorCalculo as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            anterior = _foto_detalles(calificacion)
            calificacion.origen = Calificacion.ORIGEN_MANUAL
            calificacion.save()
            _guardar_detalles(calificacion, resultado)
            _auditar(usuario, RegistroAuditoria.MODIFICAR, calificacion,
                     {"anterior": anterior, "nuevo": _foto_detalles(calificacion)})
        return _respuesta(calificacion, status.HTTP_200_OK)

    # DELETE
    with transaction.atomic():
        _auditar(usuario, RegistroAuditoria.ELIMINAR, calificacion,
                 {"calificacionId": calificacion.pk, "eventoId": calificacion.evento_id,
                  "anterior": _foto_detalles(calificacion), "nuevo": None})
        calificacion.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)
