"""Carga masiva CSV (PI-03) y endpoint de auditoría.

Usa los archivos de calificaciones/fixtures/. Ejecutar desde backend:  python -m pytest -v
"""
from decimal import Decimal
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from rest_framework.test import APIClient

from calificaciones.calculo import factores_desde_montos
from calificaciones.carga import ENCABEZADO
from calificaciones.models import Calificacion, DetalleColumna, RegistroAuditoria, Usuario

CLAVE = "Nuam.Prueba2026"
URL_CARGA = "/api/v1/calificaciones/carga"
URL_AUDITORIA = "/api/v1/auditoria"
FIXTURES = Path(__file__).resolve().parent / "fixtures"
CSV_PRUEBA = "carga_masiva_prueba_nuam.csv"
CSV_ERRORES = "carga_masiva_errores_nuam.csv"

# fila -> campo del (primer) error esperado. Las filas que no aparecen deben ser VALIDAS.
ERRORES_PRUEBA = {
    22: "descripcion", 23: "secuencia", 24: "c8-c19", 25: "c9", 26: "c11", 27: "instrumento",
    28: "fecha_pago", 29: "mercado", 30: "c8-c19", 31: "c9", 32: "secuencia", 33: "fila",
    34: "fecha_pago",
}
ERRORES_ARCHIVO_ERRORES = {
    5: "tipo_carga", 6: "tipo_carga", 7: "ejercicio", 8: "ejercicio", 9: "mercado", 10: "mercado",
    11: "instrumento", 12: "instrumento", 13: "fecha_pago", 14: "fecha_pago", 15: "fecha_pago",
    16: "secuencia", 17: "secuencia", 18: "secuencia", 19: "numero_dividendo",
    20: "numero_dividendo", 21: "valor_historico", 22: "valor_historico", 23: "descripcion",
    24: "descripcion", 25: "descripcion", 26: "descripcion", 28: "c11", 29: "c15", 30: "c8-c19",
    31: "c8", 32: "c20", 33: "c9", 34: "c8-c19", 35: "c9", 37: "secuencia", 38: "fila", 39: "fila",
}


@pytest.fixture
def datos(db, monkeypatch):
    monkeypatch.setenv("CLAVE_USUARIOS_PRUEBA", CLAVE)
    call_command("cargar_datos_prueba")


def cliente(username):
    client = APIClient()
    r = client.post("/api/v1/auth/login", {"username": username, "password": CLAVE}, format="json")
    assert r.status_code == 200, r.content
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
    return client


def archivo(nombre=None, contenido=None):
    if contenido is None:
        contenido = (FIXTURES / nombre).read_bytes()
    return SimpleUploadedFile(nombre or "carga.csv", contenido, content_type="text/csv")


def subir(client, nombre=None, contenido=None, confirmar=None):
    url = URL_CARGA + (f"?confirmar={confirmar}" if confirmar is not None else "")
    return client.post(url, {"archivo": archivo(nombre, contenido)}, format="multipart")


def fila_csv(**cambios):
    """Fila MONTOS válida (MINERA-NORTE) con cambios puntuales."""
    base = {
        "tipo_carga": "MONTOS", "ejercicio": "2025", "mercado": "ACN", "instrumento": "MINERA-NORTE",
        "fecha_pago": "15-05-2025", "secuencia": "30001", "numero_dividendo": "1",
        "valor_historico": "10,00", "descripcion": "Prueba",
        **{f"c{n}": "0" for n in range(8, 38)},
    }
    base["c8"] = "100"
    base.update(cambios)
    return ";".join(base[c] for c in ENCABEZADO)


def csv_bytes(*filas, bom=False):
    texto = "\n".join([";".join(ENCABEZADO), *filas]) + "\n"
    return (b"\xef\xbb\xbf" if bom else b"") + texto.encode("utf-8")


def revisar_estados(data, errores_esperados):
    for f in data["filas"]:
        if f["fila"] in errores_esperados:
            assert f["estado"] == "ERROR", f
            assert f["errores"], f
            assert f["errores"][0]["campo"] == errores_esperados[f["fila"]], f
            assert all(e["mensaje"] for e in f["errores"])
            assert f["factores"] is None
        else:
            assert f["estado"] == "VALIDA", f
            assert f["errores"] == []


# ---------------------------------------------------------------- previsualización

def test_preview_csv_prueba(datos):
    antes = Calificacion.objects.count()
    r = subir(cliente("corredor_a"), CSV_PRUEBA)
    assert r.status_code == 200, r.data
    assert (r.data["total"], r.data["validas"], r.data["con_error"]) == (33, 20, 13)
    assert r.data["confirmado"] is False
    revisar_estados(r.data, ERRORES_PRUEBA)

    hdu = next(f for f in r.data["filas"] if f["instrumento"] == "EMPRESA-HDU")
    assert hdu["fila"] == 2 and hdu["secuencia"] == "10001"
    assert hdu["factores"]["col8"] == "0.52277431"
    assert hdu["factores"]["col9"] == "0.17400052"
    assert hdu["factores"]["col11"] == "0.30322517"
    assert hdu["factores"]["col10"] == "0.00000000"

    mensajes = {f["fila"]: f["errores"][0]["mensaje"] for f in r.data["filas"] if f["errores"]}
    assert mensajes[23] == "La secuencia debe ser mayor a 10.000"
    assert mensajes[24] == "No hay montos para calcular"
    assert mensajes[30] == "La suma de factores no puede superar 1"
    assert "duplicada" in mensajes[32] and "fila 6" in mensajes[32]
    # previsualizar NO graba nada
    assert Calificacion.objects.count() == antes
    assert not RegistroAuditoria.objects.filter(accion="CARGA_MASIVA").exists()


def test_preview_csv_errores(datos):
    r = subir(cliente("corredor_a"), CSV_ERRORES)
    assert r.status_code == 200, r.data
    assert (r.data["total"], r.data["validas"], r.data["con_error"]) == (38, 5, 33)
    revisar_estados(r.data, ERRORES_ARCHIVO_ERRORES)
    mensajes = {f["fila"]: f["errores"][0]["mensaje"] for f in r.data["filas"] if f["errores"]}
    assert mensajes[16] == "La secuencia debe ser mayor a 10.000"
    assert mensajes[30] == "No hay montos para calcular"
    assert mensajes[34] == "La suma de factores no puede superar 1"
    assert "inyección CSV" in mensajes[25]
    assert "separador de miles" in mensajes[21]


def test_errores_se_acumulan_por_fila(datos):
    mala = fila_csv(tipo_carga="montos", ejercicio="25", mercado="XX", fecha_pago="2025-01-01",
                    secuencia="100", descripcion="=1+1", c9="-1", c10="1.5")
    r = subir(cliente("corredor_a"), contenido=csv_bytes(mala))
    campos = [e["campo"] for e in r.data["filas"][0]["errores"]]
    assert campos == ["tipo_carga", "ejercicio", "mercado", "fecha_pago", "secuencia",
                      "descripcion", "c9", "c10"]


def test_montos_que_redondean_sobre_uno_son_validos():
    """D-01: VINA-VALLE 10006 suma 1,00000001 por redondeo HALF_UP; con montos no es error."""
    montos = {n: Decimal("0") for n in range(8, 38)}
    montos.update({12: Decimal("126616000"), 14: Decimal("148849000"),
                   16: Decimal("243806000"), 19: Decimal("135466000")})
    resultado = factores_desde_montos(montos)
    assert sum(v["factor"] for v in resultado.values()) == Decimal("1.00000001")


# ---------------------------------------------------------------- archivo inválido

@pytest.mark.parametrize("contenido", [
    b"",
    b"   \n",
    "tipo;ejercicio\nMONTOS;2025\n".encode("utf-8"),
    (";".join(ENCABEZADO) + "\n").encode("utf-8"),
    "é".encode("latin-1") + b";x",
])
def test_archivo_vacio_o_encabezado_incorrecto_400(datos, contenido):
    r = subir(cliente("corredor_a"), contenido=contenido)
    assert r.status_code == 400
    assert r.data["error"]


def test_sin_archivo_400(datos):
    r = cliente("corredor_a").post(URL_CARGA, {}, format="multipart")
    assert r.status_code == 400


def test_acepta_bom_y_comillas(datos):
    fila = fila_csv(descripcion='"Dividendo ""especial""; con punto y coma"')
    r = subir(cliente("corredor_a"), contenido=csv_bytes(fila, bom=True))
    assert r.status_code == 200
    assert r.data["filas"][0]["estado"] == "VALIDA", r.data


def test_carga_solo_corredor(datos):
    for usuario in ("admin_nuam", "auditor_nuam"):
        assert subir(cliente(usuario), CSV_PRUEBA).status_code == 403


# ---------------------------------------------------------------- confirmación

def test_confirmar_graba_solo_validas_y_no_duplica(datos):
    a = cliente("corredor_a")
    corredora_a = Usuario.objects.get(username="corredor_a").corredor

    r = subir(a, CSV_PRUEBA, confirmar="true")
    assert r.status_code == 200, r.data
    assert r.data["confirmado"] is True
    assert (r.data["grabadas"], r.data["creadas"], r.data["actualizadas"]) == (20, 20, 0)
    propias = Calificacion.objects.filter(corredor=corredora_a)
    assert propias.count() == 20
    assert set(propias.values_list("origen", flat=True)) == {"ARCHIVO"}
    secuencias = set(propias.values_list("evento__secuencia", flat=True))
    assert 9999 not in secuencias and 10022 not in secuencias and 10031 not in secuencias

    hdu = propias.get(evento__instrumento__nemotecnico="EMPRESA-HDU")
    c8 = hdu.detalles.get(columna=8)
    assert c8.factor == Decimal("0.52277431") and c8.monto == Decimal("192770580")
    assert hdu.detalles.count() == 30
    assert hdu.evento.numero_dividendo == 290 and hdu.evento.valor_historico == Decimal("48.50")

    # 20 registros por calificación + 1 resumen
    assert RegistroAuditoria.objects.filter(accion="CARGA_MASIVA").count() == 21

    # Repetir la carga: actualiza, no duplica
    detalles_antes = DetalleColumna.objects.count()
    r = subir(a, CSV_PRUEBA, confirmar="true")
    assert (r.data["grabadas"], r.data["creadas"], r.data["actualizadas"]) == (20, 0, 20)
    assert propias.count() == 20
    assert DetalleColumna.objects.count() == detalles_antes


def test_confirmar_archivo_errores_graba_5(datos):
    r = subir(cliente("corredor_a"), CSV_ERRORES, confirmar="true")
    assert r.data["grabadas"] == 5
    assert Calificacion.objects.filter(origen="ARCHIVO").count() == 5


def test_corredor_b_no_ve_lo_cargado_por_a(datos):
    subir(cliente("corredor_a"), CSV_PRUEBA, confirmar="true")
    b = cliente("corredor_b")
    corredora_a = Usuario.objects.get(username="corredor_a").corredor

    listado = b.get("/api/v1/calificaciones").data
    assert all(c["oficial"] for c in listado)
    assert not any(c["corredoraId"] == corredora_a.id for c in listado)

    una = Calificacion.objects.filter(corredor=corredora_a).first()
    assert b.get(f"/api/v1/calificaciones/{una.id}").status_code == 403

    # Auditoría: corredor_b no ve las cargas de corredor_a
    assert b.get(URL_AUDITORIA, {"accion": "CARGA_MASIVA"}).data == []


# ---------------------------------------------------------------- auditoría

def test_auditoria_por_rol_y_filtro(datos):
    a = cliente("corredor_a")
    subir(a, CSV_PRUEBA, confirmar="true")
    cliente("corredor_b").get("/api/v1/calificaciones", {"corredora": 999})  # ACCESO_DENEGADO de b

    for usuario in ("admin_nuam", "auditor_nuam"):
        todo = cliente(usuario).get(URL_AUDITORIA)
        assert todo.status_code == 200
        assert len(todo.data) == RegistroAuditoria.objects.count() == 22
        fechas = [x["fecha"] for x in todo.data]
        assert fechas == sorted(fechas, reverse=True)

    admin = cliente("admin_nuam")
    cargas = admin.get(URL_AUDITORIA, {"accion": "CARGA_MASIVA"}).data
    assert len(cargas) == 21
    registro = next(x for x in cargas if x["instrumento"] == "EMPRESA-HDU")
    assert set(registro) == {"id", "fecha", "usuario", "accion", "instrumento", "secuencia", "detalle"}
    assert registro["usuario"] == "corredor_a" and registro["secuencia"] == 10001
    assert registro["detalle"]["operacion"] == "CREAR"

    propios = a.get(URL_AUDITORIA).data
    assert len(propios) == 21 and {x["usuario"] for x in propios} == {"corredor_a"}

    assert admin.get(URL_AUDITORIA, {"accion": "INVENTADA"}).status_code == 400


def test_auditoria_eliminar_conserva_instrumento(datos):
    a = cliente("corredor_a")
    subir(a, CSV_PRUEBA, confirmar="true")
    una = Calificacion.objects.get(evento__instrumento__nemotecnico="EMPRESA-HDU",
                                   corredor__isnull=False)
    assert a.delete(f"/api/v1/calificaciones/{una.id}").status_code == 204
    eliminar = cliente("auditor_nuam").get(URL_AUDITORIA, {"accion": "ELIMINAR"}).data
    assert eliminar[0]["instrumento"] == "EMPRESA-HDU" and eliminar[0]["secuencia"] == 10001


def test_carga_masiva_asigna_corredora_del_usuario(datos):
    a = cliente("corredor_a")
    r = subir(a, CSV_PRUEBA, confirmar="true")
    assert r.status_code == 200, r.data
    assert r.data["grabadas"] > 0

    corredora_a = Usuario.objects.get(username="corredor_a").corredor_id
    archivo_qs = Calificacion.objects.filter(origen=Calificacion.ORIGEN_ARCHIVO)
    assert archivo_qs.count() == r.data["grabadas"]
    assert not archivo_qs.filter(corredor__isnull=True).exists()  # nunca oficial
    assert set(archivo_qs.values_list("corredor_id", flat=True)) == {corredora_a}

    # corredor_b no ve esas calificaciones
    b = cliente("corredor_b")
    ids_b = {c["id"] for c in b.get("/api/v1/calificaciones").data}
    assert ids_b.isdisjoint(archivo_qs.values_list("id", flat=True))
    una = archivo_qs.first()
    assert b.get(f"/api/v1/calificaciones/{una.id}").status_code in (403, 404)
