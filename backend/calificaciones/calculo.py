"""Cálculo de factores de una calificación tributaria (solo Decimal, nunca float).

factor_col = monto_col / suma(montos columnas 8 a 19), redondeado ROUND_HALF_UP a 8 decimales.
"""

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

COLUMNA_MIN = 8
COLUMNA_MAX = 37
COLUMNAS_BASE = range(8, 20)  # columnas 8 a 19: base de la suma
SECUENCIA_MINIMA = 10000
PRECISION_FACTOR = Decimal("0.00000001")
CERO = Decimal("0")
UNO = Decimal("1")

MSG_SECUENCIA = "La secuencia debe ser mayor a 10.000"
MSG_SIN_MONTOS = "No hay montos para calcular"
MSG_SUMA_FACTORES = "La suma de factores no puede superar 1"


class ErrorCalculo(ValueError):
    """Error de validación del cálculo; el mensaje se devuelve tal cual al cliente."""


def _a_decimal(valor, columna):
    if isinstance(valor, float):
        valor = str(valor)  # evita arrastrar el error binario del float
    try:
        numero = Decimal(str(valor).strip())
    except (InvalidOperation, TypeError):
        raise ErrorCalculo(f"Valor inválido en la columna {columna}")
    if not numero.is_finite():
        raise ErrorCalculo(f"Valor inválido en la columna {columna}")
    return numero


def normalizar_columnas(valores):
    """{"8": "123.45", ...} -> {8: Decimal("123.45"), ...}, validando columnas 8–37 y no negativos."""
    if not isinstance(valores, dict):
        raise ErrorCalculo("Las columnas deben enviarse como objeto {\"8\": \"valor\", ...}")
    resultado = {}
    for clave, valor in valores.items():
        try:
            columna = int(str(clave).replace("col", ""))
        except ValueError:
            raise ErrorCalculo(f"Columna inválida: {clave}")
        if not COLUMNA_MIN <= columna <= COLUMNA_MAX:
            raise ErrorCalculo(f"Columna inválida: {clave} (debe estar entre 8 y 37)")
        if columna in resultado:
            raise ErrorCalculo(f"Columna repetida: {clave}")
        numero = _a_decimal(valor, columna)
        if numero < CERO:
            raise ErrorCalculo(f"El valor de la columna {columna} no puede ser negativo")
        resultado[columna] = numero
    return resultado


def validar_secuencia(secuencia):
    if secuencia is None or int(secuencia) <= SECUENCIA_MINIMA:
        raise ErrorCalculo(MSG_SECUENCIA)


def _validar_factores(factores, validar_suma=True):
    for columna, factor in factores.items():
        if factor > UNO:
            raise ErrorCalculo(f"El factor de la columna {columna} debe estar entre 0 y 1")
    suma = sum((factores.get(c, CERO) for c in COLUMNAS_BASE), CERO)
    if validar_suma and suma > UNO:
        raise ErrorCalculo(MSG_SUMA_FACTORES)
    return suma


def calcular_factores(montos, secuencia):
    """Calcula factores a partir de montos.

    Retorna {columna: {"monto": Decimal, "factor": Decimal}}.
    Lanza ErrorCalculo con el mensaje exacto si algo no cumple.
    """
    validar_secuencia(secuencia)
    return factores_desde_montos(normalizar_columnas(montos))


def factores_desde_montos(montos):
    """Montos ya normalizados {col: Decimal} -> {col: {"monto", "factor"}} (sin validar secuencia)."""
    if all(m == CERO for m in montos.values()):
        raise ErrorCalculo(MSG_SIN_MONTOS)
    base = sum((montos.get(c, CERO) for c in COLUMNAS_BASE), CERO)
    if base == CERO:
        raise ErrorCalculo(MSG_SIN_MONTOS)

    factores = {
        col: (monto / base).quantize(PRECISION_FACTOR, rounding=ROUND_HALF_UP)
        for col, monto in montos.items()
    }
    # Con montos, la suma de 8–19 es 1 por construcción; el redondeo HALF_UP independiente de
    # cada columna puede dejarla en 1,00000001 (p. ej. VINA-VALLE 10006). No es un error del
    # usuario, así que la regla «suma ≤ 1» se aplica solo a factores ingresados directamente.
    _validar_factores(factores, validar_suma=False)
    return {col: {"monto": montos[col], "factor": factores[col]} for col in sorted(montos)}


def validar_factores_directos(factores, secuencia):
    """Factores ingresados directamente (sin montos). Monto queda en 0."""
    validar_secuencia(secuencia)
    return factores_validados(normalizar_columnas(factores))


def factores_validados(factores):
    """Factores ya normalizados {col: Decimal} -> {col: {"monto": 0, "factor"}} (sin validar secuencia)."""
    if all(f == CERO for f in factores.values()):
        raise ErrorCalculo(MSG_SIN_MONTOS)
    factores = {
        col: f.quantize(PRECISION_FACTOR, rounding=ROUND_HALF_UP) for col, f in factores.items()
    }
    _validar_factores(factores)
    return {col: {"monto": CERO, "factor": factores[col]} for col in sorted(factores)}


def calcular(secuencia, montos=None, factores=None):
    """Punto de entrada único: recibe montos o factores (uno de los dos)."""
    if (montos is None) == (factores is None):
        raise ErrorCalculo("Debe enviar 'montos' o 'factores' (solo uno de los dos)")
    if montos is not None:
        return calcular_factores(montos, secuencia)
    return validar_factores_directos(factores, secuencia)
