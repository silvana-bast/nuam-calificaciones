"""Carga masiva de calificaciones desde CSV (separador «;», coma decimal, UTF-8 con o sin BOM).

Flujo:
    leer_csv(bytes)          -> filas crudas (o ErrorArchivo -> HTTP 400)
    validar_filas(filas)     -> resultado por fila, acumulando TODOS los errores de cada una
    grabar_validas(...)      -> graba solo las válidas en una transacción
"""

import csv
import io
import re
from datetime import datetime
from decimal import Decimal

from django.db import transaction

from .calculo import (
    MSG_SECUENCIA, SECUENCIA_MINIMA, ErrorCalculo, factores_desde_montos, factores_validados,
)
from .models import Calificacion, DetalleColumna, EventoCapital, Instrumento, RegistroAuditoria

COLUMNAS_DETALLE = [f"c{n}" for n in range(8, 38)]
ENCABEZADO = [
    "tipo_carga", "ejercicio", "mercado", "instrumento", "fecha_pago", "secuencia",
    "numero_dividendo", "valor_historico", "descripcion", *COLUMNAS_DETALLE,
]
TOTAL_COLUMNAS = len(ENCABEZADO)  # 39
TIPOS_CARGA = ("MONTOS", "FACTORES")
MERCADOS = ("ACN", "CFI", "FM")
MAX_DESCRIPCION = 200
MAX_ENTERO = 2147483647
MAX_BYTES = 5 * 1024 * 1024
MAX_FILAS = 5000
DECIMALES_MONTO = 4
DECIMALES_FACTOR = 8
MAX_DIGITOS_ENTEROS_MONTO = 14  # DecimalField(max_digits=18, decimal_places=4)
INICIO_PELIGROSO = ("=", "+", "-", "@", "\t", "\r")

RE_ENTERO = re.compile(r"^\d+$")
RE_DECIMAL_COMA = re.compile(r"^-?\d+(,\d+)?$")
RE_FECHA = re.compile(r"^\d{2}-\d{2}-\d{4}$")
RE_COLUMNA = re.compile(r"columna (\d+)")

VALIDA = "VALIDA"
ERROR = "ERROR"


class ErrorArchivo(ValueError):
    """Problema con el archivo completo (vacío, encabezado, codificación): HTTP 400."""


# ---------------------------------------------------------------- lectura

def leer_csv(contenido):
    """bytes -> lista de (numero_de_fila, celdas). La fila 1 es el encabezado."""
    if not contenido or not contenido.strip():
        raise ErrorArchivo("El archivo está vacío")
    if len(contenido) > MAX_BYTES:
        raise ErrorArchivo("El archivo supera el tamaño máximo de 5 MB")
    try:
        texto = contenido.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ErrorArchivo("El archivo debe estar codificado en UTF-8")

    lector = csv.reader(io.StringIO(texto, newline=""), delimiter=";", quotechar='"')
    try:
        encabezado = next(lector)
    except StopIteration:
        raise ErrorArchivo("El archivo está vacío")
    if [c.strip().lstrip("﻿") for c in encabezado] != ENCABEZADO:
        raise ErrorArchivo(
            "Encabezado incorrecto: se esperaban las 39 columnas "
            "tipo_carga;ejercicio;mercado;instrumento;fecha_pago;secuencia;"
            "numero_dividendo;valor_historico;descripcion;c8;…;c37"
        )

    filas = []
    try:
        for celdas in lector:
            if not any(c.strip() for c in celdas):
                continue  # línea en blanco
            filas.append((lector.line_num, celdas))
    except csv.Error as e:
        raise ErrorArchivo(f"El archivo CSV está mal formado: {e}")
    if not filas:
        raise ErrorArchivo("El archivo no tiene filas de datos")
    if len(filas) > MAX_FILAS:
        raise ErrorArchivo(f"El archivo supera el máximo de {MAX_FILAS} filas")
    return filas


# ---------------------------------------------------------------- validación de campos

def _entero(valor, campo, errores, minimo_exclusivo=0, mensaje_minimo=None):
    if not valor:
        errores.append((campo, f"El campo {campo} es obligatorio"))
        return None
    if not RE_ENTERO.match(valor):
        errores.append((campo, f"El campo {campo} debe ser un número entero (valor: «{valor}»)"))
        return None
    numero = int(valor)
    if numero <= minimo_exclusivo:
        errores.append((campo, mensaje_minimo or f"El campo {campo} debe ser mayor a {minimo_exclusivo}"))
        return None
    if numero > MAX_ENTERO:
        errores.append((campo, f"El campo {campo} es demasiado grande"))
        return None
    return numero


def _decimal_coma(valor, campo, errores, max_decimales, permitir_miles_msg):
    """Número con coma decimal, sin separador de miles, no negativo."""
    if not valor:
        errores.append((campo, f"La columna {campo} está vacía" if campo.startswith("c")
                        else f"El campo {campo} es obligatorio"))
        return None
    if "." in valor:
        errores.append((campo, permitir_miles_msg.format(campo=campo, valor=valor)))
        return None
    if not RE_DECIMAL_COMA.match(valor):
        errores.append((campo, f"El valor de {campo} no es numérico (valor: «{valor}»)"))
        return None
    if valor.startswith("-"):
        errores.append((campo, f"El valor de {campo} no puede ser negativo"))
        return None
    enteros, _, decimales = valor.partition(",")
    if len(decimales) > max_decimales:
        errores.append((campo, f"El valor de {campo} admite como máximo {max_decimales} decimales"))
        return None
    return Decimal(f"{enteros}.{decimales or '0'}")


def _validar_fila(celdas, instrumentos):
    """Valida una fila de 39 columnas. Retorna (datos, errores)."""
    v = dict(zip(ENCABEZADO, (c.strip() for c in celdas)))
    errores = []
    datos = {}

    # tipo_carga
    tipo = v["tipo_carga"]
    if tipo not in TIPOS_CARGA:
        errores.append(("tipo_carga", f"tipo_carga debe ser MONTOS o FACTORES (valor: «{tipo}»)"))
        tipo = None

    # ejercicio
    if re.fullmatch(r"\d{4}", v["ejercicio"]):
        datos["ejercicio"] = int(v["ejercicio"])
    else:
        errores.append(("ejercicio", f"El ejercicio debe ser un año de 4 dígitos (valor: «{v['ejercicio']}»)"))

    # mercado + instrumento
    mercado = v["mercado"]
    if mercado not in MERCADOS:
        errores.append(("mercado", f"El mercado debe ser ACN, CFI o FM (valor: «{mercado}»)"))
        mercado = None
    nemo = v["instrumento"]
    if not nemo:
        errores.append(("instrumento", "El instrumento es obligatorio"))
    elif mercado:
        instrumento = instrumentos.get((mercado, nemo))
        if instrumento is None:
            errores.append(("instrumento", f"El instrumento {nemo} no existe en el mercado {mercado}"))
        else:
            datos["instrumento"] = instrumento

    # fecha_pago
    fecha = v["fecha_pago"]
    if not fecha:
        errores.append(("fecha_pago", "La fecha de pago es obligatoria"))
    elif not RE_FECHA.match(fecha):
        errores.append(("fecha_pago", f"La fecha de pago debe tener formato dd-mm-aaaa (valor: «{fecha}»)"))
    else:
        try:
            datos["fecha_pago"] = datetime.strptime(fecha, "%d-%m-%Y").date()
        except ValueError:
            errores.append(("fecha_pago", f"La fecha de pago no es una fecha válida (valor: «{fecha}»)"))

    # secuencia, numero_dividendo
    datos["secuencia"] = _entero(v["secuencia"], "secuencia", errores,
                                 minimo_exclusivo=SECUENCIA_MINIMA, mensaje_minimo=MSG_SECUENCIA)
    datos["numero_dividendo"] = _entero(v["numero_dividendo"], "numero_dividendo", errores)

    # valor_historico
    datos["valor_historico"] = _decimal_coma(
        v["valor_historico"], "valor_historico", errores, DECIMALES_MONTO,
        "El valor_historico no debe usar separador de miles; use solo coma decimal (valor: «{valor}»)",
    )

    # descripcion
    desc = v["descripcion"]
    if not desc:
        errores.append(("descripcion", "La descripción es obligatoria"))
    elif len(desc) > MAX_DESCRIPCION:
        errores.append(("descripcion", f"La descripción supera los {MAX_DESCRIPCION} caracteres ({len(desc)})"))
    elif celdas[ENCABEZADO.index("descripcion")].lstrip(" ").startswith(INICIO_PELIGROSO):
        errores.append(("descripcion", "La descripción no puede comenzar con = + - @ (posible inyección CSV)"))
    else:
        datos["descripcion"] = desc

    # c8 – c37
    es_factor = tipo == "FACTORES"
    max_dec = DECIMALES_FACTOR if es_factor else DECIMALES_MONTO
    columnas = {}
    for campo in COLUMNAS_DETALLE:
        numero = _decimal_coma(
            v[campo], campo, errores, max_dec,
            "La columna {campo} usa punto; el separador decimal es la coma y no se aceptan "
            "separadores de miles (valor: «{valor}»)",
        )
        if numero is None:
            continue
        if es_factor and numero > 1:
            errores.append((campo, f"El factor de {campo} debe estar entre 0 y 1"))
            continue
        if not es_factor and len(str(int(numero))) > MAX_DIGITOS_ENTEROS_MONTO:
            errores.append((campo, f"El monto de {campo} es demasiado grande"))
            continue
        columnas[int(campo[1:])] = numero

    # cálculo (solo si todas las columnas son válidas y se conoce el tipo)
    if tipo and len(columnas) == len(COLUMNAS_DETALLE):
        try:
            datos["resultado"] = (
                factores_desde_montos(columnas) if tipo == "MONTOS" else factores_validados(columnas)
            )
        except ErrorCalculo as e:
            m = RE_COLUMNA.search(str(e))
            errores.append((f"c{m.group(1)}" if m else "c8-c19", str(e)))
    datos["tipo_carga"] = tipo
    return datos, errores


def validar_filas(filas):
    """Valida todas las filas. Retorna lista de dicts listos para la respuesta (+ '_datos' internos)."""
    instrumentos = {(i.mercado, i.nemotecnico): i for i in Instrumento.objects.all()}
    vistos = {}
    resultado = []
    for numero, celdas in filas:
        instrumento_txt = celdas[3].strip() if len(celdas) > 3 else ""
        secuencia_txt = celdas[5].strip() if len(celdas) > 5 else ""
        errores = []
        datos = {}
        if len(celdas) != TOTAL_COLUMNAS:
            errores.append(("fila", f"La fila tiene {len(celdas)} columnas; se esperaban {TOTAL_COLUMNAS}"))
        else:
            datos, errores = _validar_fila(celdas, instrumentos)
            clave = (instrumento_txt, celdas[1].strip(), secuencia_txt)
            if clave in vistos:
                errores.append((
                    "secuencia",
                    f"Fila duplicada en el archivo: {instrumento_txt}, ejercicio {clave[1]}, "
                    f"secuencia {secuencia_txt} ya aparece en la fila {vistos[clave]}",
                ))
            else:
                vistos[clave] = numero

        valida = not errores
        factores = None
        if valida:
            factores = {f"col{c}": f"{v['factor']:.8f}" for c, v in datos["resultado"].items()}
        resultado.append({
            "fila": numero,
            "instrumento": instrumento_txt,
            "secuencia": secuencia_txt,
            "estado": VALIDA if valida else ERROR,
            "errores": [{"campo": c, "mensaje": m} for c, m in errores],
            "factores": factores,
            "_datos": datos if valida else None,
        })
    return resultado


def resumen(filas_validadas, **extra):
    validas = sum(1 for f in filas_validadas if f["estado"] == VALIDA)
    return {
        "total": len(filas_validadas),
        "validas": validas,
        "con_error": len(filas_validadas) - validas,
        **extra,
        "filas": [{k: v for k, v in f.items() if not k.startswith("_")} for f in filas_validadas],
    }


# ---------------------------------------------------------------- grabación

def _foto(calificacion):
    return {
        f"col{d.columna}": {"monto": str(d.monto), "factor": str(d.factor)}
        for d in calificacion.detalles.all().order_by("columna")
    }


@transaction.atomic
def grabar_validas(filas_validadas, usuario, nombre_archivo):
    """Graba SOLO las filas válidas para la corredora del usuario. Retorna (creadas, actualizadas)."""
    creadas = actualizadas = 0
    for fila in filas_validadas:
        d = fila["_datos"]
        if d is None:
            continue
        evento, _ = EventoCapital.objects.get_or_create(
            instrumento=d["instrumento"], ejercicio=d["ejercicio"], secuencia=d["secuencia"],
            defaults={
                "fecha_pago": d["fecha_pago"],
                "descripcion": d["descripcion"],
                "numero_dividendo": d["numero_dividendo"],
                "valor_historico": d["valor_historico"],
            },
        )
        calificacion = (
            Calificacion.objects.select_for_update()
            .filter(evento=evento, corredor_id=usuario.corredor_id).first()
        )
        if calificacion:
            anterior = _foto(calificacion)
            calificacion.origen = Calificacion.ORIGEN_ARCHIVO
            calificacion.save()
            calificacion.detalles.all().delete()
            operacion = "MODIFICAR"
            actualizadas += 1
        else:
            anterior = None
            calificacion = Calificacion.objects.create(
                evento=evento,
                corredor_id=usuario.corredor_id,
                origen=Calificacion.ORIGEN_ARCHIVO,
                creado_por=usuario,
                calificacion_oficial=Calificacion.objects.filter(
                    evento=evento, corredor__isnull=True).first(),
            )
            operacion = "CREAR"
            creadas += 1
        DetalleColumna.objects.bulk_create([
            DetalleColumna(calificacion=calificacion, columna=c, monto=v["monto"], factor=v["factor"])
            for c, v in d["resultado"].items()
        ])
        RegistroAuditoria.objects.create(
            usuario=usuario,
            accion=RegistroAuditoria.CARGA_MASIVA,
            calificacion=calificacion,
            detalle={
                "archivo": nombre_archivo, "fila": fila["fila"], "operacion": operacion,
                "tipoCarga": d["tipo_carga"],
                "instrumento": d["instrumento"].nemotecnico, "secuencia": d["secuencia"],
                "anterior": anterior, "nuevo": _foto(calificacion),
            },
        )

    total = len(filas_validadas)
    validas = creadas + actualizadas
    RegistroAuditoria.objects.create(
        usuario=usuario,
        accion=RegistroAuditoria.CARGA_MASIVA,
        detalle={
            "archivo": nombre_archivo, "resumen": True, "total": total, "validas": validas,
            "con_error": total - validas, "creadas": creadas, "actualizadas": actualizadas,
        },
    )
    return creadas, actualizadas
