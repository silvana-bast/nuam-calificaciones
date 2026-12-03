import { useEffect, useMemo, useState } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  actualizarCalificacion,
  guardarCalificacion,
  obtenerCalificacion,
} from "../api/calificaciones";
import {
  MERCADOS,
  etiquetaMercado,
  formatearFactor8,
  formatearMonto,
  normalizarMercado,
} from "../utils/formatters";

const COLUMNAS_8_A_19 = [
  "col8", "col9", "col10", "col11", "col12", "col13",
  "col14", "col15", "col16", "col17", "col18", "col19",
];

function montoATexto(valor) {
  if (valor === undefined || valor === null || valor === "") return "0";
  const num = Number(String(valor).replace(",", "."));
  if (Number.isNaN(num)) return String(valor);
  // "52277.4310" -> "52277,431"
  return String(num).replace(".", ",");
}

function extraerMontosIniciales(registroBase) {
  const fuente = registroBase?.montos || {};
  return COLUMNAS_8_A_19.reduce((acc, col, idx) => {
    acc[col] = montoATexto(fuente[col] ?? fuente[String(idx + 8)]);
    return acc;
  }, {});
}

function crearEstadoInicial(registroBase, esAjuste) {
  return {
    ejercicio: registroBase?.ejercicio ?? new Date().getFullYear(),
    mercado: normalizarMercado(registroBase?.mercado),
    instrumento: registroBase?.instrumento ?? "",
    fechaPago: registroBase?.fechaPago ?? "",
    descripcion: registroBase?.descripcion ?? "",
    secuencia: registroBase?.secuencia ?? "",
    isfut: registroBase?.isfut ?? "No",
    // Un ajuste parte de los montos oficiales; una edición, de los propios.
    montos: extraerMontosIniciales(registroBase),
    esAjuste,
  };
}

function aNumero(texto) {
  const raw = String(texto ?? "").trim().replace(",", ".");
  if (raw === "") return 0;
  return Number(raw);
}

export default function IngresoPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { corredoraActiva, setAccesoDenegado403 } = useAuth();

  const esAjuste = searchParams.get("modo") === "ajuste";
  const esEdicion = Boolean(id) && !esAjuste;
  // En edición y ajuste el evento ya existe: sus datos no se modifican aquí.
  const eventoBloqueado = Boolean(id);

  const [paso, setPaso] = useState(1);
  const [formData, setFormData] = useState(() =>
    crearEstadoInicial(id ? location.state?.registro : null, esAjuste)
  );
  const [errorPaso, setErrorPaso] = useState("");
  const [errorApi, setErrorApi] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let activo = true;
    setPaso(1);
    setErrorPaso("");
    setErrorApi("");

    if (!id) {
      setFormData(crearEstadoInicial(null, false));
      return undefined;
    }

    const estatal = location.state?.registro;
    if (estatal) {
      setFormData(crearEstadoInicial(estatal, esAjuste));
      return undefined;
    }

    obtenerCalificacion(id)
      .then((data) => {
        if (activo) setFormData(crearEstadoInicial(data, esAjuste));
      })
      .catch((error) => {
        if (!activo) return;
        const msg =
          error?.mensajeNormalizado || "No se pudo cargar la calificación.";
        if (error?.response?.status === 403) setAccesoDenegado403(msg);
        setErrorApi(msg);
      });

    return () => {
      activo = false;
    };
  }, [id, location.state, esAjuste, setAccesoDenegado403]);

  const factoresCalculados = useMemo(() => {
    const montos = COLUMNAS_8_A_19.map((col) => {
      const num = aNumero(formData.montos[col]);
      return Number.isNaN(num) || num < 0 ? 0 : num;
    });
    const total = montos.reduce((acc, m) => acc + m, 0);

    return COLUMNAS_8_A_19.map((col, idx) => ({
      columna: col,
      numero: idx + 8,
      monto: montos[idx],
      factor: total > 0 ? montos[idx] / total : 0,
    }));
  }, [formData.montos]);

  const sumaFactores = useMemo(
    () =>
      factoresCalculados.reduce(
        (acc, item) => acc + Number(item.factor.toFixed(8)),
        0
      ),
    [factoresCalculados]
  );

  function actualizarCampo(campo, valor) {
    setErrorPaso("");
    setErrorApi("");
    setFormData((prev) => ({ ...prev, [campo]: valor }));
  }

  function actualizarMonto(col, valor) {
    setErrorPaso("");
    setErrorApi("");
    setFormData((prev) => ({
      ...prev,
      montos: { ...prev.montos, [col]: valor },
    }));
  }

  function validarPaso1() {
    const ejercicio = Number(formData.ejercicio);
    if (!Number.isInteger(ejercicio) || ejercicio < 1900 || ejercicio > 9999) {
      return "El ejercicio debe ser un año de 4 dígitos.";
    }
    if (!String(formData.instrumento || "").trim()) {
      return "Debes ingresar el instrumento.";
    }
    if (
      !eventoBloqueado &&
      !/^\d{2}-\d{2}-\d{4}$/.test(String(formData.fechaPago || "").trim())
    ) {
      return "La fecha de pago debe tener formato dd-mm-aaaa.";
    }
    if (!String(formData.descripcion || "").trim()) {
      return "Debes ingresar una descripción del evento.";
    }
    const secuencia = Number(formData.secuencia);
    if (!Number.isInteger(secuencia) || secuencia <= 10000) {
      return "La secuencia debe ser mayor a 10.000";
    }
    return "";
  }

  function validarPaso2() {
    for (const [idx, col] of COLUMNAS_8_A_19.entries()) {
      const num = aNumero(formData.montos[col]);
      if (Number.isNaN(num)) {
        return `El monto de la columna ${idx + 8} no es numérico (usa coma decimal, sin separador de miles).`;
      }
      if (num < 0) return `El monto de la columna ${idx + 8} no puede ser negativo.`;
    }
    if (factoresCalculados.every((item) => item.monto === 0)) {
      return "No hay montos para calcular";
    }
    return "";
  }

  function avanzarPaso() {
    setErrorApi("");
    const err = paso === 1 ? validarPaso1() : validarPaso2();
    if (err) {
      setErrorPaso(err);
      return;
    }
    setPaso((prev) => prev + 1);
  }

  function retrocederPaso() {
    setErrorPaso("");
    setErrorApi("");
    if (paso > 1) {
      setPaso((prev) => prev - 1);
    } else {
      navigate("/mantenedor");
    }
  }

  async function confirmarEnvio(evento) {
    evento.preventDefault();
    if (paso !== 3) return;

    const err1 = validarPaso1();
    if (err1) {
      setPaso(1);
      setErrorPaso(err1);
      return;
    }
    const err2 = validarPaso2();
    if (err2) {
      setPaso(2);
      setErrorPaso(err2);
      return;
    }

    setGuardando(true);
    setErrorApi("");

    // Se envía el texto (coma -> punto); el backend calcula con Decimal.
    const montos = COLUMNAS_8_A_19.reduce((acc, col, idx) => {
      const raw = String(formData.montos[col] ?? "").trim().replace(",", ".");
      acc[String(idx + 8)] = raw === "" ? "0" : raw;
      return acc;
    }, {});

    const payload = esEdicion
      ? { montos }
      : {
          mercado: formData.mercado,
          instrumento: String(formData.instrumento).trim().toUpperCase(),
          ejercicio: Number(formData.ejercicio),
          secuencia: Number(formData.secuencia),
          fechaPago: String(formData.fechaPago).trim(),
          descripcion: String(formData.descripcion).trim(),
          isfut: formData.isfut,
          montos,
        };

    try {
      if (esEdicion) {
        await actualizarCalificacion(id, payload);
      } else {
        await guardarCalificacion(payload);
      }
      // Solo se vuelve al listado si el backend respondió 2xx.
      navigate("/mantenedor", {
        state: { mensajeExito: "Calificación guardada" },
      });
    } catch (error) {
      const status = error?.response?.status;
      const base =
        error?.mensajeNormalizado || "No se pudo guardar la calificación.";
      let msg = base;
      if (status === 403) msg = `Acceso denegado: ${base}`;
      else if (status >= 500)
        msg = `Error del servidor (${status}). La calificación no se guardó.`;
      else if (!status)
        msg = "No hay conexión con el servidor. La calificación no se guardó.";
      if (status === 403) setAccesoDenegado403(base);
      setErrorApi(msg);
    } finally {
      setGuardando(false);
    }
  }

  const titulo = esAjuste
    ? `Crear ajuste · ${formData.instrumento || "Calificación oficial"}`
    : esEdicion
      ? `Editar calificación · ${formData.instrumento || `#${id}`}`
      : "Ingresar calificación";

  function clasePaso(n) {
    if (paso === n) return "paso-item activo";
    if (paso > n) return "paso-item completado";
    return "paso-item";
  }

  return (
    <section className="panel">
      <div className="barra-panel barra-mantenedor">
        <div>
          <span className="indicador" />
          <strong>{titulo}</strong>
        </div>
        <span className="etiqueta">PASO {paso} DE 3</span>
      </div>

      <div className="stepper-pasos" aria-label="Progreso del ingreso">
        <div className={clasePaso(1)}>
          <span>1</span> Datos del evento
        </div>
        <div className={clasePaso(2)}>
          <span>2</span> Montos columnas 8 a 19
        </div>
        <div className={clasePaso(3)}>
          <span>3</span> Factores calculados y confirmar
        </div>
      </div>

      <form className="contenedor-wizard" onSubmit={confirmarEnvio} noValidate>
        {paso === 1 && (
          <div className="campos-formulario">
            <label>
              Ejercicio
              <input
                type="number"
                value={formData.ejercicio}
                onChange={(e) => actualizarCampo("ejercicio", e.target.value)}
                disabled={eventoBloqueado}
              />
            </label>

            <label>
              Mercado
              <select
                value={formData.mercado}
                onChange={(e) => actualizarCampo("mercado", e.target.value)}
                disabled={eventoBloqueado}
              >
                {MERCADOS.map((m) => (
                  <option key={m.valor} value={m.valor}>
                    {m.etiqueta}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Instrumento
              <input
                type="text"
                value={formData.instrumento}
                onChange={(e) => actualizarCampo("instrumento", e.target.value)}
                placeholder="Ej.: EMPRESA-HDU"
                disabled={eventoBloqueado}
              />
            </label>

            <label>
              Fecha de pago
              <input
                type="text"
                value={formData.fechaPago}
                onChange={(e) => actualizarCampo("fechaPago", e.target.value)}
                placeholder="DD-MM-AAAA"
                disabled={eventoBloqueado}
              />
            </label>

            <label className="campo-completo">
              Descripción
              <input
                type="text"
                value={formData.descripcion}
                onChange={(e) => actualizarCampo("descripcion", e.target.value)}
                placeholder="Ej.: Dividendo definitivo"
                maxLength={200}
                disabled={eventoBloqueado}
              />
            </label>

            <label>
              Secuencia del evento ({">"} 10.000)
              <input
                type="number"
                value={formData.secuencia}
                onChange={(e) => actualizarCampo("secuencia", e.target.value)}
                placeholder="Ej.: 10500"
                disabled={eventoBloqueado}
              />
            </label>

            <label>
              ISFUT
              <select
                value={formData.isfut}
                onChange={(e) => actualizarCampo("isfut", e.target.value)}
                disabled={eventoBloqueado}
              >
                <option value="No">No</option>
                <option value="Sí">Sí</option>
              </select>
            </label>
          </div>
        )}

        {paso === 2 && (
          <div>
            <p className="subtitulo-paso">
              Ingresa los montos de las columnas <strong>8 a 19</strong> (coma
              decimal, sin separador de miles). Al retroceder o avanzar se
              conservan todos los valores.
            </p>
            <div className="grilla-columnas-12">
              {COLUMNAS_8_A_19.map((col, index) => (
                <label key={col} className="campo-monto">
                  Columna {index + 8}
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formData.montos[col]}
                    onChange={(e) => actualizarMonto(col, e.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {paso === 3 && (
          <div className="resumen-paso-3">
            <div className="resumen-evento-box">
              <h3>Resumen del evento</h3>
              <p>
                <strong>Corredora:</strong> {corredoraActiva} ·{" "}
                <strong>Instrumento:</strong>{" "}
                {String(formData.instrumento).toUpperCase() || "—"} ·{" "}
                <strong>Secuencia:</strong> {formData.secuencia || "—"}
              </p>
              <p>
                <strong>Mercado:</strong> {etiquetaMercado(formData.mercado)} ·{" "}
                <strong>Ejercicio:</strong> {formData.ejercicio} ·{" "}
                <strong>Fecha de pago:</strong> {formData.fechaPago || "—"} ·{" "}
                <strong>ISFUT:</strong> {formData.isfut} ·{" "}
                <strong>Descripción:</strong> {formData.descripcion || "—"}
              </p>
            </div>

            <div className="tabla-contenedor">
              <table>
                <thead>
                  <tr>
                    <th>Columna</th>
                    <th>Monto ingresado</th>
                    <th>Factor calculado</th>
                  </tr>
                </thead>
                <tbody>
                  {factoresCalculados.map((item) => (
                    <tr key={item.columna}>
                      <td>Columna {item.numero}</td>
                      <td>{formatearMonto(item.monto)}</td>
                      <td>{formatearFactor8(item.factor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="caja-suma-factores">
              <span>Suma factores</span>
              <strong>{formatearFactor8(sumaFactores)}</strong>
            </div>
          </div>
        )}

        {(errorPaso || errorApi) && (
          <div className="mensaje mensaje-error" role="alert">
            <span>{errorApi || errorPaso}</span>
          </div>
        )}

        <div className="botones-formulario">
          <button
            type="button"
            className="boton boton-secundario"
            onClick={retrocederPaso}
            disabled={guardando}
          >
            Volver
          </button>

          {paso < 3 ? (
            <button
              key="siguiente"
              type="button"
              className="boton boton-principal"
              onClick={avanzarPaso}
            >
              Siguiente paso
            </button>
          ) : (
            <button
              key="confirmar"
              type="submit"
              className="boton boton-principal"
              disabled={guardando}
            >
              {guardando ? "Confirmando..." : "Confirmar"}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
