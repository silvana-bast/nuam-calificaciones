from decimal import Decimal

from django.contrib.auth.models import AbstractUser
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

# Create your models here.
class Corredor(models.Model):
    """Corredora de bolsa (Cliente de NUAM)"""
    rut = models.CharField(max_length=12, unique=True)
    razon_social = models.CharField(max_length=150)
    activo = models.BooleanField(default=True)

    class Meta:
        verbose_name = "corredora"
        verbose_name_plural = "Corredoras"

    def __str__(self):
        return self.razon_social


class Rol(models.Model):
    """Rol de usuario"""
    ADMINISTRADOR = "ADMINISTRADOR"
    CORREDOR = "CORREDOR"
    AUDITOR = "AUDITOR"
    OPCIONES = [
        (ADMINISTRADOR, "Administrador"),
        (CORREDOR, "Corredor"),
        (AUDITOR, "Auditor"),
    ]
    nombre = models.CharField(max_length=20, choices=OPCIONES, unique=True)

    class Meta:
        verbose_name = "rol"
        verbose_name_plural = "Roles"

    def __str__(self):
        return self.get_nombre_display()


class Usuario(AbstractUser):
    """Usuario del sistema: tiene un rol, y si es corredor, su corredora"""
    rol = models.ForeignKey(Rol, on_delete=models.PROTECT, null=True, blank=True)
    corredor = models.ForeignKey(Corredor, on_delete=models.PROTECT, null=True, blank=True)

    @property
    def es_corredor(self):
        return self.rol is not None and self.rol.nombre == Rol.CORREDOR


class Instrumento(models.Model):
    """Instrumento financiero ej: acción COPEC)"""
    ACN = "ACN"
    CFI = "CFI"
    FM = "FM"
    MERCADOS = [
        (ACN, "Acciones"),
        (CFI, "Cuotas de fondos de inversión"),
        (FM, "Fondos mutuos"),
    ]

    nemotecnico = models.CharField(max_length=20)
    mercado = models.CharField(max_length=20, choices=MERCADOS)
    descripcion = models.CharField(max_length=150, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['nemotecnico', 'mercado'], name='uq_instrumento_nemo_mercado'),
            models.CheckConstraint(
                condition=Q(mercado__in=["ACN", "CFI", "FM"]),
                name="ck_instrumento_mercado_valido",
            ),
        ]

    def __str__(self):
        return f"{self.nemotecnico} ({self.mercado})"


class EventoCapital(models.Model):
    """Evento de capital de un instrumento financiero ej: dividendo"""
    instrumento = models.ForeignKey(Instrumento, on_delete=models.PROTECT)
    ejercicio = models.PositiveIntegerField()
    secuencia = models.PositiveIntegerField()
    fecha_pago = models.DateField()
    descripcion = models.CharField(max_length=200, blank=True)
    isfut = models.BooleanField(default=False)
    numero_dividendo = models.PositiveIntegerField(null=True, blank=True)
    valor_historico = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)

    class Meta:
        verbose_name = "evento de capital"
        verbose_name_plural = "Eventos de capital"
        constraints = [
            models.CheckConstraint(
                condition=Q(secuencia__gt=10000),
                name="ck_evento_secuencia_gt_10000",
            ),
            models.CheckConstraint(
                condition=Q(numero_dividendo__isnull=True) | Q(numero_dividendo__gt=0),
                name="ck_evento_numero_dividendo_gt_0",
            ),
            models.CheckConstraint(
                condition=Q(valor_historico__isnull=True) | Q(valor_historico__gte=0),
                name="ck_evento_valor_historico_gte_0",
            ),
            models.UniqueConstraint(
                fields=['instrumento', 'ejercicio', 'secuencia'],
                name='uq_evento_instrumento_ejercicio_secuencia',
            ),
        ]

    def __str__(self):
        return f"{self.instrumento.nemotecnico} {self.ejercicio} #{self.secuencia}"


class Calificacion(models.Model):
    """Calificación tributaria de un evento.

    corredor vacío (NULL) = calificación OFICIAL de la Bolsa.
    corredor con valor    = calificación propia de esa corredora.
    """

    ORIGEN_BOLSA = "BOLSA"
    ORIGEN_MANUAL = "MANUAL"
    ORIGEN_ARCHIVO = "ARCHIVO"
    ORIGENES = [
        (ORIGEN_BOLSA, "Bolsa"),
        (ORIGEN_MANUAL, "Manual"),
        (ORIGEN_ARCHIVO, "Archivo"),
    ]

    evento = models.ForeignKey(
        EventoCapital, on_delete=models.PROTECT, related_name="calificaciones"
    )
    corredor = models.ForeignKey(
        Corredor, on_delete=models.PROTECT, null=True, blank=True
    )
    origen = models.CharField(max_length=10, choices=ORIGENES, default=ORIGEN_MANUAL)
    calificacion_oficial = models.ForeignKey(
        "self", on_delete=models.PROTECT, null=True, blank=True, related_name="ajustes"
    )
    creado_por = models.ForeignKey(
        Usuario, on_delete=models.PROTECT, null=True, blank=True
    )
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "calificación"
        verbose_name_plural = "calificaciones"
        constraints = [
            models.UniqueConstraint(
                fields=["evento", "corredor"],
                name="uq_calificacion_evento_corredor",
                nulls_distinct=False,
            ),
        ]

    @property
    def es_oficial(self):
        return self.corredor_id is None

    def __str__(self):
        dueno = self.corredor or "Bolsa (oficial)"
        return f"{self.evento} - {dueno}"


class DetalleColumna(models.Model):
    """Monto y factor de una columna del certificado (columnas 8 a 37)."""

    calificacion = models.ForeignKey(
        Calificacion, on_delete=models.CASCADE, related_name="detalles"
    )
    columna = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(8), MaxValueValidator(37)]
    )
    monto = models.DecimalField(max_digits=18, decimal_places=4, default=Decimal("0"))
    factor = models.DecimalField(
        max_digits=9,
        decimal_places=8,
        default=Decimal("0"),
        validators=[MinValueValidator(Decimal("0")), MaxValueValidator(Decimal("1"))],
    )

    class Meta:
        verbose_name = "detalle de columna"
        verbose_name_plural = "detalles de columna"
        ordering = ["columna"]
        constraints = [
            models.CheckConstraint(
                condition=Q(columna__gte=8) & Q(columna__lte=37),
                name="ck_detalle_columna_8_37",
            ),
            models.CheckConstraint(
                condition=Q(factor__gte=0) & Q(factor__lte=1),
                name="ck_detalle_factor_0_1",
            ),
            models.UniqueConstraint(
                fields=["calificacion", "columna"],
                name="uq_detalle_calif_columna",
            ),
        ]

    def __str__(self):
        return f"Col {self.columna}: {self.factor}"

class RegistroAuditoria(models.Model):
    """Registro de auditoría: quién hizo qué, cuándo y sobre qué calificación."""

    CREAR = "CREAR"
    MODIFICAR = "MODIFICAR"
    ELIMINAR = "ELIMINAR"
    ACCESO_DENEGADO = "ACCESO_DENEGADO"
    CARGA_MASIVA = "CARGA_MASIVA"
    ACCIONES = [
        (CREAR, "Crear"),
        (MODIFICAR, "Modificar"),
        (ELIMINAR, "Eliminar"),
        (ACCESO_DENEGADO, "Acceso denegado"),
        (CARGA_MASIVA, "Carga masiva"),
    ]

    usuario = models.ForeignKey(Usuario, on_delete=models.SET_NULL, null=True, blank=True)
    fecha = models.DateTimeField(auto_now_add=True)
    accion = models.CharField(max_length=20, choices=ACCIONES)
    calificacion = models.ForeignKey(
        Calificacion, on_delete=models.SET_NULL, null=True, blank=True, related_name="auditoria"
    )
    detalle = models.JSONField(default=dict, blank=True)

    class Meta:
        verbose_name = "registro de auditoría"
        verbose_name_plural = "registros de auditoría"
        ordering = ["-fecha"]

    def __str__(self):
        return f"{self.fecha:%Y-%m-%d %H:%M} {self.usuario} {self.accion}"
