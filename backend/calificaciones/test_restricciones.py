"""Pruebas de borde de las restricciones de la tabla 28 (PB-01 a PB-08).

Ejecutar desde la carpeta backend con:  python -m pytest -v
"""
from datetime import date
from decimal import Decimal

import pytest
from django.core.management import call_command
from django.db import IntegrityError, transaction

from calificaciones.models import (
    Calificacion, Corredor, DetalleColumna, EventoCapital, Instrumento, Rol, Usuario,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def base():
    corredora_a = Corredor.objects.create(rut="76111111-1", razon_social="Corredora A")
    corredora_b = Corredor.objects.create(rut="76222222-2", razon_social="Corredora B")
    copec = Instrumento.objects.create(nemotecnico="COPEC", mercado="Acciones")
    evento = EventoCapital.objects.create(
        instrumento=copec, ejercicio=2026, secuencia=10452, fecha_pago=date(2026, 5, 12)
    )
    oficial = Calificacion.objects.create(evento=evento, corredor=None, origen="BOLSA")
    return {"a": corredora_a, "b": corredora_b, "copec": copec, "evento": evento, "oficial": oficial}


def falla(funcion):
    """Devuelve True si la base de datos rechaza la operación."""
    try:
        with transaction.atomic():
            funcion()
    except IntegrityError:
        return True
    return False


def test_pb01_rut_unico(base):
    assert falla(lambda: Corredor.objects.create(rut="76111111-1", razon_social="Copia"))


def test_pb02_nemotecnico_mercado_unicos(base):
    assert falla(lambda: Instrumento.objects.create(nemotecnico="COPEC", mercado="Acciones"))
    assert not falla(lambda: Instrumento.objects.create(nemotecnico="COPEC", mercado="CFI"))


def test_pb03_secuencia_borde(base):
    nuevo = lambda s: EventoCapital.objects.create(
        instrumento=base["copec"], ejercicio=2026, secuencia=s, fecha_pago=date(2026, 6, 1))
    assert falla(lambda: nuevo(10000))
    assert not falla(lambda: nuevo(10001))


def test_pb04_una_sola_oficial_por_evento(base):
    assert falla(lambda: Calificacion.objects.create(evento=base["evento"], corredor=None))


def test_pb05_una_calificacion_por_corredora_y_evento(base):
    assert not falla(lambda: Calificacion.objects.create(evento=base["evento"], corredor=base["a"]))
    assert not falla(lambda: Calificacion.objects.create(evento=base["evento"], corredor=base["b"]))
    assert falla(lambda: Calificacion.objects.create(evento=base["evento"], corredor=base["a"]))


@pytest.mark.parametrize("columna,rechazada", [(7, True), (8, False), (37, False), (38, True)])
def test_pb06_columna_entre_8_y_37(base, columna, rechazada):
    crear = lambda: DetalleColumna.objects.create(calificacion=base["oficial"], columna=columna)
    assert falla(crear) is rechazada


@pytest.mark.parametrize("factor,rechazado", [
    ("0", False), ("1", False), ("0.52277431", False), ("1.00000001", True), ("-0.00000001", True),
])
def test_pb07_factor_entre_0_y_1(base, factor, rechazado):
    crear = lambda: DetalleColumna.objects.create(
        calificacion=base["oficial"], columna=8, factor=Decimal(factor))
    assert falla(crear) is rechazado


def test_pb08_factor_conserva_ocho_decimales(base):
    DetalleColumna.objects.create(calificacion=base["oficial"], columna=8, factor=Decimal("0.52277431"))
    guardado = DetalleColumna.objects.get(calificacion=base["oficial"], columna=8).factor
    assert guardado == Decimal("0.52277431")


def test_ps03_contrasenas_con_argon2():
    usuario = Usuario.objects.create(username="prueba")
    usuario.set_password("Clave.Segura.2026")
    usuario.save()
    assert usuario.password.startswith("argon2$argon2id$")
    assert usuario.check_password("Clave.Segura.2026")
    assert "Clave.Segura.2026" not in usuario.password


def test_pi02_datos_de_prueba_idempotentes():
    call_command("cargar_datos_prueba")
    call_command("cargar_datos_prueba")
    assert Corredor.objects.count() == 2
    assert Rol.objects.count() == 3
    assert Usuario.objects.count() == 4
    oficial = Calificacion.objects.get(corredor__isnull=True)
    assert oficial.detalles.count() == 3