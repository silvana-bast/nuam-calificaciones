"""PF-01 y PF-02: pruebas funcionales del cálculo de factores."""
from decimal import Decimal

import pytest

from calificaciones.calculo import (
    MSG_SECUENCIA, MSG_SIN_MONTOS, MSG_SUMA_FACTORES, ErrorCalculo, calcular,
)

SECUENCIA_OK = 10452


def montos_pf01():
    montos = {str(c): "0" for c in range(8, 20)}
    montos.update({"8": "52277.4310", "9": "17400.0520", "11": "30322.5170"})
    return montos


def test_pf01_calculo_factores():
    resultado = calcular(SECUENCIA_OK, montos=montos_pf01())
    assert resultado[8]["factor"] == Decimal("0.52277431")
    assert resultado[9]["factor"] == Decimal("0.17400052")
    assert resultado[11]["factor"] == Decimal("0.30322517")
    assert resultado[10]["factor"] == Decimal("0")
    assert resultado[8]["monto"] == Decimal("52277.4310")
    suma = sum(v["factor"] for v in resultado.values())
    assert suma <= Decimal("1")
    assert all(isinstance(v["factor"], Decimal) for v in resultado.values())


def test_pf01_redondeo_half_up():
    # 1/3 = 0.333333333... -> 0.33333333 ; 2/3 = 0.6666666666... -> 0.66666667
    r = calcular(SECUENCIA_OK, montos={"8": "1", "9": "2"})
    assert r[8]["factor"] == Decimal("0.33333333")
    assert r[9]["factor"] == Decimal("0.66666667")


def test_pf01_factores_directos():
    r = calcular(SECUENCIA_OK, factores={"8": "0.5", "9": "0.25"})
    assert r[8]["factor"] == Decimal("0.50000000")
    assert r[9]["monto"] == Decimal("0")


@pytest.mark.parametrize("secuencia", [10000, 9999, 1])
def test_pf02_secuencia_invalida(secuencia):
    with pytest.raises(ErrorCalculo) as e:
        calcular(secuencia, montos=montos_pf01())
    assert str(e.value) == MSG_SECUENCIA == "La secuencia debe ser mayor a 10.000"


def test_pf02_montos_en_cero():
    with pytest.raises(ErrorCalculo) as e:
        calcular(SECUENCIA_OK, montos={str(c): "0" for c in range(8, 20)})
    assert str(e.value) == MSG_SIN_MONTOS == "No hay montos para calcular"


def test_pf02_suma_factores_mayor_a_uno():
    with pytest.raises(ErrorCalculo) as e:
        calcular(SECUENCIA_OK, factores={"8": "0.6", "9": "0.5"})
    assert str(e.value) == MSG_SUMA_FACTORES == "La suma de factores no puede superar 1"
