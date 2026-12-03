from decimal import Decimal

from rest_framework import serializers

from .models import Calificacion, RegistroAuditoria, Usuario


class UsuarioMeSerializer(serializers.ModelSerializer):
    """Datos del usuario autenticado para el endpoint /api/v1/auth/me."""

    rol = serializers.CharField(source="rol.nombre", default=None)
    corredora = serializers.SerializerMethodField()

    class Meta:
        model = Usuario
        fields = ["id", "username", "first_name", "last_name", "email", "rol", "corredora"]

    def get_corredora(self, usuario):
        if usuario.corredor is None:
            return None
        return {
            "id": usuario.corredor.id,
            "rut": usuario.corredor.rut,
            "razonSocial": usuario.corredor.razon_social,
        }


class CalificacionSerializer(serializers.ModelSerializer):
    """JSON de una calificación, con los nombres que usa el frontend."""

    corredora = serializers.SerializerMethodField()
    corredoraId = serializers.IntegerField(source="corredor_id")
    eventoId = serializers.IntegerField(source="evento_id")
    ejercicio = serializers.IntegerField(source="evento.ejercicio")
    mercado = serializers.CharField(source="evento.instrumento.mercado")
    instrumento = serializers.CharField(source="evento.instrumento.nemotecnico")
    fechaPago = serializers.DateField(source="evento.fecha_pago", format="%d-%m-%Y")
    descripcion = serializers.CharField(source="evento.descripcion")
    secuencia = serializers.CharField(source="evento.secuencia")
    isfut = serializers.SerializerMethodField()
    origen = serializers.CharField(source="get_origen_display")
    oficial = serializers.BooleanField(source="es_oficial")
    factores = serializers.SerializerMethodField()
    sumaFactores = serializers.SerializerMethodField()
    montos = serializers.SerializerMethodField()

    class Meta:
        model = Calificacion
        fields = [
            "id", "corredora", "corredoraId", "eventoId", "ejercicio", "mercado", "instrumento",
            "fechaPago", "descripcion", "secuencia", "isfut", "origen", "oficial",
            "factores", "sumaFactores", "montos",
        ]

    def get_corredora(self, obj):
        return obj.corredor.razon_social if obj.corredor else "Bolsa de Santiago (oficial)"

    def get_isfut(self, obj):
        return "Sí" if obj.evento.isfut else "No"

    def get_factores(self, obj):
        return {f"col{d.columna}": f"{d.factor:.8f}" for d in obj.detalles.all()}

    def get_sumaFactores(self, obj):
        suma = sum((d.factor for d in obj.detalles.all()), start=Decimal("0"))
        return f"{suma:.8f}"

    def get_montos(self, obj):
        return {f"col{d.columna}": f"{d.monto:.4f}" for d in obj.detalles.all()}

class RegistroAuditoriaSerializer(serializers.ModelSerializer):
    """Registro de auditoría para GET /api/v1/auditoria."""

    usuario = serializers.SerializerMethodField()
    instrumento = serializers.SerializerMethodField()
    secuencia = serializers.SerializerMethodField()

    class Meta:
        model = RegistroAuditoria
        fields = ["id", "fecha", "usuario", "accion", "instrumento", "secuencia", "detalle"]

    def get_usuario(self, obj):
        return obj.usuario.username if obj.usuario else None

    def get_instrumento(self, obj):
        if obj.calificacion:
            return obj.calificacion.evento.instrumento.nemotecnico
        return (obj.detalle or {}).get("instrumento")

    def get_secuencia(self, obj):
        if obj.calificacion:
            return obj.calificacion.evento.secuencia
        return (obj.detalle or {}).get("secuencia")
