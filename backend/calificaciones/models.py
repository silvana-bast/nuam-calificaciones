from django.contrib.auth.models import AbstractUser
from django.db import models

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
    nemotecnico = models.CharField(max_length=20)
    mercado = models.CharField(max_length=20)
    descripcion = models.CharField(max_length=150, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['nemotecnico', 'mercado'], name='uq_instrumento_nemo_mercado'),
        ]

    def __str__(self):
        return f"{self.nemotecnico} ({self.mercado})"