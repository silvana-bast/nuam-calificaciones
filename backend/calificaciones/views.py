import logging
from datetime import date, datetime

from django.db import transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import carga
from .calculo import ErrorCalculo, calcular, validar_secuencia
from .models import (
    Calificacion, DetalleColumna, EventoCapital, Instrumento, RegistroAuditoria, Rol,
)
from .serializers import CalificacionSerializer, RegistroAuditoriaSerializer, UsuarioMeSerializer

logger = logging.getLogger(__name__)

MSG_OTRA_CORREDORA = "No tienes permiso para ver datos de otra corredora."


# ---------------------------------------------------------------- utilidades

def _auditar(usuario, accion, calificacion=None, detalle=None):
    detalle = dict(detalle or {})
    if calificacion is not None:
        # Se guarda instrumento y secuencia para que el registro siga siendo legible
        # aunque la calificación se elimine después (FK SET_NULL).
        detalle.setdefault("instrumento", calificacion.evento.instrumento.nemotecnico)
        detalle.setdefault("secuencia", calificacion.evento.secuencia)
    RegistroAuditoria.objects.create(
        usuario=usuario, accion=accion, calificacion=calificacion, detalle=detalle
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
    """GET /api/v1/calificaciones?ejercicio=&mercado=&instrumento=&origen=&q=&corredora=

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
        "origen": "origen__iexact",
    }
    for parametro, campo in filtros.items():
        valor = request.query_params.get(parametro)
        if valor:
            if parametro == "ejercicio" and not valor.isdigit():
                return Response({"error": "El ejercicio debe ser numérico"},
                                status=status.HTTP_400_BAD_REQUEST)
            consulta = consulta.filter(**{campo: valor})

    texto = (request.query_params.get("q") or "").strip()
    if texto:
        consulta = consulta.filter(
            Q(evento__instrumento__nemotecnico__icontains=texto)
            | Q(evento__descripcion__icontains=texto)
        )

    consulta = consulta.select_related(
        "evento__instrumento", "corredor"
    ).prefetch_related("detalles").order_by("-evento__ejercicio", "evento__secuencia")

    return Response(CalificacionSerializer(consulta, many=True).data)


MERCADOS_ALIAS = {
    "ACN": Instrumento.ACN, "ACCIONES": Instrumento.ACN,
    "CFI": Instrumento.CFI, "CUOTAS DE FONDOS DE INVERSION": Instrumento.CFI,
    "CUOTAS DE FONDOS DE INVERSIÓN": Instrumento.CFI,
    "FM": Instrumento.FM, "FONDOS MUTUOS": Instrumento.FM,
}
SI = {"si", "sí", "true", "1", "yes"}


def _parsear_fecha(valor):
    if isinstance(valor, date):
        return valor
    texto = str(valor or "").strip()
    for formato in ("%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(texto, formato).date()
        except ValueError:
            continue
    raise ErrorCalculo("La fecha de pago debe tener formato dd-mm-aaaa")


def _entero(valor, campo):
    try:
        return int(str(valor).strip())
    except (TypeError, ValueError):
        raise ErrorCalculo(f"El campo {campo} debe ser un número entero")


def _resolver_evento(data):
    """Busca el evento por instrumento + ejercicio + secuencia, o lo crea (RF11: sin duplicar).

    Compatibilidad: si viene "evento" (id) se usa directamente.
    """
    if data.get("evento") not in (None, ""):
        try:
            return EventoCapital.objects.get(pk=int(data.get("evento")))
        except (TypeError, ValueError, EventoCapital.DoesNotExist):
            raise ErrorCalculo("Evento de capital no encontrado")

    mercado_txt = str(data.get("mercado") or "").strip().upper()
    mercado = MERCADOS_ALIAS.get(mercado_txt)
    if mercado is None:
        raise ErrorCalculo("El mercado debe ser ACN, CFI o FM")
    nemo = str(data.get("instrumento") or "").strip().upper()
    if not nemo:
        raise ErrorCalculo("El instrumento es obligatorio")
    ejercicio = _entero(data.get("ejercicio"), "ejercicio")
    if not 1900 <= ejercicio <= 9999:
        raise ErrorCalculo("El ejercicio debe ser un año de 4 dígitos")
    secuencia = _entero(data.get("secuencia"), "secuencia")
    validar_secuencia(secuencia)

    instrumento = Instrumento.objects.filter(nemotecnico__iexact=nemo, mercado=mercado).first()
    if instrumento is None:
        raise ErrorCalculo(f"El instrumento {nemo} no existe en el mercado {mercado}")

    existente = EventoCapital.objects.filter(
        instrumento=instrumento, ejercicio=ejercicio, secuencia=secuencia).first()
    if existente:
        return existente

    descripcion = str(data.get("descripcion") or "").strip()
    if not descripcion:
        raise ErrorCalculo("La descripción es obligatoria")
    if len(descripcion) > 200:
        raise ErrorCalculo("La descripción supera los 200 caracteres")
    fecha_pago = _parsear_fecha(data.get("fechaPago") or data.get("fecha_pago"))
    isfut = str(data.get("isfut") or "").strip().lower() in SI
    # get_or_create respeta la restricción única (instrumento, ejercicio, secuencia).
    evento, _ = EventoCapital.objects.get_or_create(
        instrumento=instrumento, ejercicio=ejercicio, secuencia=secuencia,
        defaults={"fecha_pago": fecha_pago, "descripcion": descripcion, "isfut": isfut},
    )
    return evento


def crear_o_actualizar_calificacion(request):
    """POST /api/v1/calificaciones  (solo CORREDOR)

    Body: {"mercado": "ACN", "instrumento": "COPEC", "ejercicio": 2026, "secuencia": 10452,
           "fechaPago": "dd-mm-aaaa", "descripcion": "...", "isfut": "No",
           "montos": {"8": "52277.4310", ...}}   (o "factores" en vez de "montos")
    El evento se busca por instrumento + ejercicio + secuencia o se crea (no se duplica).
    Se acepta también {"evento": <id>, ...}.
    La calificación SIEMPRE queda con la corredora del usuario (nunca oficial).
    Crea (201) o, si ya existe para (evento, corredora del token), actualiza (200).
    """
    usuario = request.user
    if not usuario.es_corredor or usuario.corredor_id is None:
        return _acceso_denegado(request, "Solo un corredor puede ingresar calificaciones.")

    try:
        # Todo en una transacción: si el cálculo falla no queda un evento huérfano.
        with transaction.atomic():
            evento = _resolver_evento(request.data)
            resultado = _calcular_desde_body(request.data, evento.secuencia)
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

    except ErrorCalculo as e:
        return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)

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


VERDADERO = {"true", "1", "si", "sí", "yes"}


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def carga_masiva(request):
    """POST /api/v1/calificaciones/carga?confirmar=false|true  (multipart, campo «archivo»; solo CORREDOR)

    confirmar=false (por defecto): previsualiza sin grabar.
    confirmar=true: graba SOLO las filas válidas (origen ARCHIVO) y audita CARGA_MASIVA.
    """
    usuario = request.user
    if not usuario.es_corredor or usuario.corredor_id is None:
        return _acceso_denegado(request, "Solo un corredor puede realizar cargas masivas.")

    archivo = request.FILES.get("archivo")
    if archivo is None:
        return Response({"error": "Debe adjuntar el archivo CSV en el campo «archivo»"},
                        status=status.HTTP_400_BAD_REQUEST)
    if archivo.size > carga.MAX_BYTES:
        return Response({"error": "El archivo supera el tamaño máximo de 5 MB"},
                        status=status.HTTP_400_BAD_REQUEST)
    try:
        filas = carga.leer_csv(archivo.read())
    except carga.ErrorArchivo as e:
        return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)

    validadas = carga.validar_filas(filas)
    confirmar = request.query_params.get("confirmar", "false").strip().lower() in VERDADERO
    if not confirmar:
        return Response(carga.resumen(validadas, confirmado=False))

    creadas, actualizadas = carga.grabar_validas(validadas, usuario, archivo.name)
    return Response(carga.resumen(
        validadas, confirmado=True, grabadas=creadas + actualizadas,
        creadas=creadas, actualizadas=actualizadas,
    ))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def auditoria(request):
    """GET /api/v1/auditoria?accion=CREAR|MODIFICAR|ELIMINAR|ACCESO_DENEGADO|CARGA_MASIVA

    AUDITOR y ADMINISTRADOR ven todo; CORREDOR solo lo de su corredora.
    """
    usuario = request.user
    rol = usuario.rol.nombre if usuario.rol else None
    consulta = RegistroAuditoria.objects.select_related(
        "usuario", "calificacion__evento__instrumento"
    ).order_by("-fecha", "-id")

    if rol in (Rol.ADMINISTRADOR, Rol.AUDITOR):
        pass
    elif rol == Rol.CORREDOR and usuario.corredor_id:
        consulta = consulta.filter(
            Q(usuario__corredor_id=usuario.corredor_id) | Q(calificacion__corredor_id=usuario.corredor_id)
        )
    else:
        return _acceso_denegado(request, "No tienes permiso para ver la auditoría.")

    accion = request.query_params.get("accion")
    if accion:
        validas = [a for a, _ in RegistroAuditoria.ACCIONES]
        if accion not in validas:
            return Response({"error": f"Acción inválida. Valores permitidos: {', '.join(validas)}"},
                            status=status.HTTP_400_BAD_REQUEST)
        consulta = consulta.filter(accion=accion)

    return Response(RegistroAuditoriaSerializer(consulta[:1000], many=True).data)
