"""PF-02 (sin crear registros) y PI-01: integración de la API con APIClient."""
from decimal import Decimal

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from calificaciones.models import Calificacion, EventoCapital, RegistroAuditoria, Usuario

CLAVE = "Nuam.Prueba2026"
URL = "/api/v1/calificaciones"


@pytest.fixture
def datos(db, monkeypatch):
    monkeypatch.setenv("CLAVE_USUARIOS_PRUEBA", CLAVE)
    call_command("cargar_datos_prueba")
    return EventoCapital.objects.get(secuencia=10452)


def cliente_logueado(username):
    client = APIClient()
    r = client.post("/api/v1/auth/login", {"username": username, "password": CLAVE}, format="json")
    assert r.status_code == 200, r.content
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
    return client


def montos_pf01(col9="17400.0520"):
    montos = {str(c): "0" for c in range(8, 20)}
    montos.update({"8": "52277.4310", "9": col9, "11": "30322.5170"})
    return montos


def propias(usuario):
    return Calificacion.objects.filter(corredor=usuario.corredor)


def test_pi01_flujo_completo(datos):
    client = cliente_logueado("corredor_a")
    usuario = Usuario.objects.get(username="corredor_a")

    # 1) POST crea -> 201
    r = client.post(URL, {"evento": datos.id, "montos": montos_pf01()}, format="json")
    assert r.status_code == 201, r.data
    assert r.data["corredoraId"] == usuario.corredor_id
    assert r.data["factores"]["col8"] == "0.52277431"
    assert r.data["factores"]["col9"] == "0.17400052"
    assert r.data["factores"]["col11"] == "0.30322517"
    assert r.data["montos"]["col8"] == "52277.4310"
    assert Decimal(r.data["sumaFactores"]) <= 1
    cal = Calificacion.objects.get(pk=r.data["id"])
    assert cal.origen == Calificacion.ORIGEN_MANUAL
    assert cal.creado_por == usuario
    assert cal.calificacion_oficial is not None

    # 2) GET detalle
    r = client.get(f"{URL}/{cal.id}")
    assert r.status_code == 200
    assert r.data["factores"]["col8"] == "0.52277431"

    # 3) POST con col9 modificada -> 200, sin duplicar
    r = client.post(URL, {"evento": datos.id, "montos": montos_pf01(col9="27400.0520")}, format="json")
    assert r.status_code == 200, r.data
    assert r.data["id"] == cal.id
    assert propias(usuario).count() == 1
    assert r.data["montos"]["col9"] == "27400.0520"

    # 4) Auditoría: CREAR y MODIFICAR con valores anteriores y nuevos
    registros = RegistroAuditoria.objects.filter(calificacion=cal).order_by("fecha", "id")
    assert [x.accion for x in registros] == ["CREAR", "MODIFICAR"]
    modificar = registros[1]
    assert modificar.usuario == usuario
    assert modificar.detalle["anterior"]["col9"]["monto"] == "17400.0520"
    assert modificar.detalle["nuevo"]["col9"]["monto"] == "27400.0520"


@pytest.mark.parametrize("body, mensaje", [
    ({"montos": {str(c): "0" for c in range(8, 20)}}, "No hay montos para calcular"),
    ({"factores": {"8": "0.6", "9": "0.5"}}, "La suma de factores no puede superar 1"),
])
def test_pf02_api_no_crea_registros(datos, body, mensaje):
    client = cliente_logueado("corredor_a")
    antes = (Calificacion.objects.count(), RegistroAuditoria.objects.count())
    r = client.post(URL, {"evento": datos.id, **body}, format="json")
    assert r.status_code == 400
    assert r.data["error"] == mensaje
    assert (Calificacion.objects.count(), RegistroAuditoria.objects.count()) == antes


def test_detalle_otra_corredora_403_y_auditoria(datos):
    a = cliente_logueado("corredor_a")
    r = a.post(URL, {"evento": datos.id, "montos": montos_pf01()}, format="json")
    cal_id = r.data["id"]

    b = cliente_logueado("corredor_b")
    assert b.get(f"{URL}/{cal_id}").status_code == 403
    assert b.put(f"{URL}/{cal_id}", {"montos": montos_pf01()}, format="json").status_code == 403
    assert b.delete(f"{URL}/{cal_id}").status_code == 403
    assert RegistroAuditoria.objects.filter(accion="ACCESO_DENEGADO", calificacion_id=cal_id).count() == 3

    # El oficial se puede leer, pero no modificar ni borrar
    oficial = Calificacion.objects.get(evento=datos, corredor__isnull=True)
    assert b.get(f"{URL}/{oficial.id}").status_code == 200
    assert b.delete(f"{URL}/{oficial.id}").status_code == 403
    assert b.put(f"{URL}/{oficial.id}", {"montos": montos_pf01()}, format="json").status_code == 403


def test_listado_otra_corredora_audita(datos):
    a = cliente_logueado("corredor_a")
    otra = Usuario.objects.get(username="corredor_b").corredor_id
    assert a.get(URL, {"corredora": otra}).status_code == 403
    assert RegistroAuditoria.objects.filter(accion="ACCESO_DENEGADO").count() == 1


def test_post_solo_corredor(datos):
    admin = cliente_logueado("admin_nuam")
    r = admin.post(URL, {"evento": datos.id, "montos": montos_pf01()}, format="json")
    assert r.status_code == 403


def test_put_y_delete_propios(datos):
    a = cliente_logueado("corredor_a")
    cal_id = a.post(URL, {"evento": datos.id, "montos": montos_pf01()}, format="json").data["id"]
    r = a.put(f"{URL}/{cal_id}", {"factores": {"8": "0.4", "9": "0.4"}}, format="json")
    assert r.status_code == 200
    assert r.data["factores"] == {"col8": "0.40000000", "col9": "0.40000000"}
    assert a.delete(f"{URL}/{cal_id}").status_code == 204
    assert not Calificacion.objects.filter(pk=cal_id).exists()
    acciones = list(RegistroAuditoria.objects.order_by("id").values_list("accion", flat=True))
    assert acciones == ["CREAR", "MODIFICAR", "ELIMINAR"]


# ---------------------------------------------------------------- ingreso sin ID de evento

def body_hdu(**cambios):
    """Formulario /ingreso tal como lo envía el frontend: datos del evento + montos 8–19."""
    body = {
        "mercado": "ACN", "instrumento": "EMPRESA-HDU", "ejercicio": 2025, "secuencia": 10501,
        "fechaPago": "15-05-2025", "descripcion": "Dividendo HDU", "isfut": "No",
        "montos": montos_pf01(),
    }
    body.update(cambios)
    return body


def test_post_sin_id_evento_crea_evento_y_calificacion(datos):
    client = cliente_logueado("corredor_a")
    usuario = Usuario.objects.get(username="corredor_a")

    r = client.post(URL, body_hdu(), format="json")
    assert r.status_code == 201, r.data
    assert r.data["factores"]["col8"] == "0.52277431"
    assert Decimal(r.data["sumaFactores"]) <= 1
    assert r.data["corredoraId"] == usuario.corredor_id
    assert r.data["oficial"] is False

    cal = Calificacion.objects.get(pk=r.data["id"])
    assert cal.corredor_id == usuario.corredor_id  # nunca NULL (oficial)
    evento = cal.evento
    assert (evento.instrumento.nemotecnico, evento.ejercicio, evento.secuencia) == ("EMPRESA-HDU", 2025, 10501)
    assert evento.descripcion == "Dividendo HDU"

    # Aparece en la grilla del corredor (GET), también con filtros
    ids = [c["id"] for c in client.get(URL).data]
    assert cal.id in ids
    ids = [c["id"] for c in client.get(URL, {"ejercicio": 2025, "mercado": "ACN", "origen": "Manual",
                                             "q": "hdu"}).data]
    assert ids == [cal.id]

    # Repetir: no duplica el evento (RF11) ni la calificación
    r = client.post(URL, body_hdu(mercado="Acciones"), format="json")
    assert r.status_code == 200, r.data
    assert EventoCapital.objects.filter(secuencia=10501).count() == 1
    assert propias(usuario).count() == 1


def test_post_reutiliza_evento_existente(datos):
    client = cliente_logueado("corredor_a")
    antes = EventoCapital.objects.count()
    r = client.post(URL, body_hdu(instrumento="COPEC", ejercicio=2026, secuencia=10452), format="json")
    assert r.status_code == 201, r.data
    assert EventoCapital.objects.count() == antes
    assert Calificacion.objects.get(pk=r.data["id"]).evento_id == datos.id


@pytest.mark.parametrize("cambios, mensaje", [
    ({"secuencia": 10000}, "La secuencia debe ser mayor a 10.000"),
    ({"instrumento": "NO-EXISTE"}, "El instrumento NO-EXISTE no existe en el mercado ACN"),
    ({"mercado": "XX"}, "El mercado debe ser ACN, CFI o FM"),
    ({"fechaPago": "2025/99/99"}, "La fecha de pago debe tener formato dd-mm-aaaa"),
    ({"montos": {str(c): "0" for c in range(8, 20)}}, "No hay montos para calcular"),
])
def test_post_sin_id_evento_errores_no_graban(datos, cambios, mensaje):
    client = cliente_logueado("corredor_a")
    antes = (EventoCapital.objects.count(), Calificacion.objects.count())
    r = client.post(URL, body_hdu(**cambios), format="json")
    assert r.status_code == 400
    assert r.data["error"] == mensaje
    assert (EventoCapital.objects.count(), Calificacion.objects.count()) == antes


def test_corredor_b_no_ve_ni_edita_lo_de_corredor_a(datos):
    a = cliente_logueado("corredor_a")
    cal_id = a.post(URL, body_hdu(), format="json").data["id"]

    b = cliente_logueado("corredor_b")
    assert cal_id not in [c["id"] for c in b.get(URL).data]
    assert b.get(f"{URL}/{cal_id}").status_code in (403, 404)
    assert b.put(f"{URL}/{cal_id}", {"montos": montos_pf01()}, format="json").status_code in (403, 404)
    assert b.delete(f"{URL}/{cal_id}").status_code in (403, 404)
    assert Calificacion.objects.filter(pk=cal_id).exists()
