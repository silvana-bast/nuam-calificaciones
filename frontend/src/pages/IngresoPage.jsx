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
import { calcularSumaFactores, formatearFactor8 } from "../utils/formatters";

const COLUMNAS_8_A_19 = [
  "col8", "col9", "col10", "col11", "col12", "col13",
  "col14", "col15", "col16", "col17", "col18", "col19",
];

function extraerMontosIniciales(registroBase) {
  const fuente = registroBase?.montos || registroBase?.montosCol8a19 || {};
  return COLUMNAS_8_A_19.reduce((acc, col, idx) => {
    const numCol = String(idx + 8);
    acc[col] = fuente[col] ?? fuente[numCol] ?? 0;
    return acc;
  }, {});
}

function extraerEventoId(registroBase) {
  if (!registroBase) return "";
  const candidatos = [
    registroBase.eventoId,
    registroBase.evento_id,
    registroBase.evento,
    registroBase.eventoCapital,
  ];
  for (const c of candidatos) {
    if (c === undefined || c === null || c === "") continue;
    if (typeof c === "object") {
      const idObj = c.id ?? c.eventoId ?? c.pk;
      if (idObj !== undefined && idObj !== null && idObj !== "") {
        return String(idObj);
      }
      continue;
    }
    return String(c);
  }
  return "";
}

function crearEstadoInicial(registroBase, esAjuste) {
  return {
    evento: extraerEventoId(registroBase),
    ejercicio: registroBase?.ejercicio ?? 2025,
    mercado: registroBase?.mercado ?? "Acciones",
    instrumento: registroBase?.instrumento ?? "",
    fechaPago: registroBase?.fechaPago ?? "",
    descripcion: esAjuste
      ? `Ajuste - ${registroBase?.descripcion || ""}`.trim()
      : registroBase?.descripcion ?? "",
    secuencia: esAjuste ? "" : registroBase?.secuencia ?? "",
    isfut: registroBase?.isfut ?? "No",
    origen: esAjuste ? "Manual" : registroBase?.origen ?? "Manual",
    montos: extraerMontosIniciales(registroBase),
  };
}

export default function IngresoPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { corredoraActiva, setAccesoDenegado403 } = useAuth();

  const esAjuste = searchParams.get("modo") === "ajuste";
  const esEdicion = Boolean(id) && !esAjuste;
  const esNuevo = !id;
  const registroEstado = esNuevo ? null : location.state?.registro || null;

  const [registroCargado, setRegistroCargado] = useState(registroEstado);
  const [paso, setPaso] = useState(1);
  const [formData, setFormData] = useState(() =>
    crearEstadoInicial(registroEstado, esAjuste)
  );
  const [errorPaso, setErrorPaso] = useState("");
  const [errorApi, setErrorApi] = useState("");
  const [guardando, setGuardando] = useState(false);

  // El campo se muestra (y se exige) al crear/ajustar, o si el registro no trae evento.
  const mostrarCampoEvento = !esEdicion || !formData.evento;

  useEffect(() => {
    let activo = true;
    const estatal = id ? location.state?.registro || null : null;

    if (estatal) {
      setRegistroCargado(estatal);
      setFormData(crearEstadoInicial(estatal, esAjuste));
      setPaso(1);
      setErrorPaso("");
      setErrorApi("");
      return () => {
        activo = false;
      };
    }

    if (!id) {
      setRegistroCargado(null);
      setFormData(crearEstadoInicial(null, esAjuste));
      setPaso(1);
      setErrorPaso("");
      setErrorApi("");
      return () => {
        activo = false;
      };
    }

    obtenerCalificacion(id)
      .then((data) => {
        if (!activo) return;
        setRegistroCargado(data);
        setFormData(crearEstadoInicial(data, esAjuste));
      })
      .catch((error) => {
        if (!activo) return;
        const msg =
          error?.mensajeNormalizado || "No se pudo cargar la calificación.";
        if (error?.response?.status === 403) {
          setAccesoDenegado403(msg);
        }
        setErrorApi(msg);
      });

    return () => {
      activo = false;
    };
  }, [id, location.state, esAjuste, setAccesoDenegado403]);

  const factoresCalculados = useMemo(() => {
    const mapaBackend = registroCargado?.factores;
    const totalMontos = COLUMNAS_8_A_19.reduce((acc, col) => {
      const val = Number(String(formData.montos[col] ?? 0).replace(",", "."));
      return acc + (Number.isNaN(val) ? 0 : val);
    }, 0);

    const divisorBase = totalMontos > 0 ? totalMontos : 1;

    return COLUMNAS_8_A_19.map((col, idx) => {
      const montoNum = Number(
        String(formData.montos[col] ?? 0).replace(",", ".")
      );
      const montoValido = Number.isNaN(montoNum) ? 0 : montoNum;
      const factorBackend =
        !esAjuste && mapaBackend && mapaBackend[col] !== undefined
          ? Number(String(mapaBackend[col]).replace(",", "."))
          : null;
      const factor =
        factorBackend !== null && !Number.isNaN(factorBackend)
          ? factorBackend
          : totalMontos > 0
            ? montoValido / divisorBase
            : 0;

      return {
        columna: col.toUpperCase(),
        numero: idx + 8,
        monto: montoValido,
        factor,
        factorFormateado: formatearFactor8(factor),
      };
    });
  }, [formData.montos, registroCargado, esAjuste]);

  const sumaFactoresNumero = useMemo(() => {
    if (!esAjuste && registroCargado?.sumaFactores !== undefined) {
      const num = Number(
        String(registroCargado.sumaFactores).replace(",", ".")
      );
      if (!Number.isNaN(num)) return num;
    }
    const mapaFactores = factoresCalculados.reduce((acc, item) => {
      acc[`f${item.numero}`] = item.factor;
      return acc;
    }, {});
    return calcularSumaFactores(mapaFactores);
  }, [factoresCalculados, registroCargado, esAjuste]);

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
      montos: {
        ...prev.montos,
        [col]: valor,
      },
    }));
  }

  function validarPaso1() {
    if (mostrarCampoEvento && !String(formData.evento || "").trim()) {
      return "Debes ingresar el ID del evento de capital.";
    }
    if (!String(formData.instrumento || "").trim()) {
      return "Debes ingresar el instrumento.";
    }
    if (!String(formData.descripcion || "").trim()) {
      return "Debes ingresar una descripción del evento.";
    }
    const secuenciaNum = Number(formData.secuencia);
    if (Number.isNaN(secuenciaNum) || secuenciaNum <= 10000) {
      return "La secuencia debe ser mayor a 10.000";
    }
    return "";
  }

  function avanzarPaso() {
    setErrorApi("");
    if (paso === 1) {
      const err = validarPaso1();
      if (err) {
        setErrorPaso(err);
        return;
      }
      setPaso(2);
      return;
    }
    if (paso === 2) {
      setPaso(3);
    }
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
    const err1 = validarPaso1();
    if (err1) {
      setPaso(1);
      setErrorPaso(err1);
      return;
    }

    setGuardando(true);
    setErrorApi("");

    const montosPayload = COLUMNAS_8_A_19.reduce((acc, col, idx) => {
      const numCol = String(idx + 8);
      const raw = String(formData.montos[col] ?? 0).replace(",", ".");
      const parsed = Number(raw);
      acc[numCol] = Number.isNaN(parsed) ? "0" : String(parsed);
      return acc;
    }, {});

    const payload = {
      evento: Number(formData.evento),
      montos: montosPayload,
    };

    try {
      if (esEdicion) {
        await actualizarCalificacion(id, payload);
      } else {
        await guardarCalificacion(payload);
      }

      const etiquetaInst = formData.instrumento.trim().toUpperCase();
      navigate("/mantenedor", {
        state: {
          mensajeExito: esAjuste
            ? `Ajuste creado para ${etiquetaInst}.`
            : esEdicion
              ? `Calificación ${etiquetaInst} actualizada.`
              : `Calificación ${etiquetaInst} registrada.`,
        },
      });
    } catch (error) {
      const msg =
        error?.mensajeNormalizado ||
        "Error de validación devuelto por la API.";
      if (error?.response?.status === 403) {
        setAccesoDenegado403(msg);
      }
      setErrorApi(msg);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="panel">
      <div className="barra-panel barra-mantenedor">
        <div>
          <span className="indicador" />
          <strong>
            {esAjuste
              ? `Crear ajuste · ${formData.instrumento || "Calificación oficial"}`
              : esEdicion
                ? `Editar calificación · ${formData.instrumento || `#${id}`}`
                : "Ingresar calificación"}
          </strong>
        </div>
        <span className="etiqueta">PASO {paso} DE 3</span>
      </div>

      <div className="stepper-pasos" aria-label="Progreso del ingreso">
        <div
          className={
            paso === 1
              ? "paso-item activo"
              : paso > 1
                ? "paso-item completado"
                : "paso-item"
          }
        >
          <span>1</span> Datos del evento
        </div>
        <div
          className={
            paso === 2
              ? "paso-item activo"
              : paso > 2
                ? "paso-item completado"
                : "paso-item"
          }
        >
          <span>2</span> Montos columnas 8 a 19
        </div>
        <div className={paso === 3 ? "paso-item activo" : "paso-item"}>
          <span>3</span> Factores calculados y confirmar
        </div>
      </div>

      <form className="contenedor-wizard" onSubmit={confirmarEnvio}>
        {paso === 1 && (
          <div className="campos-formulario">
            {mostrarCampoEvento && (
              <label>
                ID Evento de capital
                <input
                  type="number"
                  value={formData.evento}
                  onChange={(e) => actualizarCampo("evento", e.target.value)}
                  placeholder="Ej.: 1"
                  required
                />
              </label>
            )}

            <label>
              Ejercicio
              <input
                type="number"
                value={formData.ejercicio}
                onChange={(e) => actualizarCampo("ejercicio", e.target.value)}
                required
              />
            </label>

            <label>
              Mercado
              <select
                value={formData.mercado}
                onChange={(e) => actualizarCampo("mercado", e.target.value)}
              >
                <option value="Acciones">Acciones</option>
                <option value="CFI">CFI</option>
                <option value="Fondos mutuos">Fondos mutuos</option>
              </select>
            </label>

            <label>
              Instrumento
              <input
                type="text"
                value={formData.instrumento}
                onChange={(e) => actualizarCampo("instrumento", e.target.value)}
                placeholder="Ej.: COPEC"
                required
              />
            </label>

            <label>
              Fecha de pago
              <input
                type="text"
                value={formData.fechaPago}
                onChange={(e) => actualizarCampo("fechaPago", e.target.value)}
                placeholder="DD-MM-AAAA"
              />
            </label>

            <label className="campo-completo">
              Descripción
              <input
                type="text"
                value={formData.descripcion}
                onChange={(e) => actualizarCampo("descripcion", e.target.value)}
                placeholder="Ej.: Dividendo definitivo"
                required
              />
            </label>

            <label>
              Secuencia del evento ({">"} 10.000)
              <input
                type="number"
                value={formData.secuencia}
                onChange={(e) => actualizarCampo("secuencia", e.target.value)}
                placeholder="Ej.: 10500"
                required
              />
            </label>

            <label>
              ISFUT
              <select
                value={formData.isfut}
                onChange={(e) => actualizarCampo("isfut", e.target.value)}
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
              Ingresa los montos correspondientes a las columnas{" "}
              <strong>8 a 19</strong>. Al retroceder o avanzar se conservan todos
              los valores.
            </p>
            <div className="grilla-columnas-12">
              {COLUMNAS_8_A_19.map((col, index) => (
                <label key={col} className="campo-monto">
                  Columna {index + 8}
                  <input
                    type="number"
                    step="any"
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
                <strong>Instrumento:</strong> {formData.instrumento || "—"} ·{" "}
                <strong>Secuencia:</strong> {formData.secuencia || "—"}
              </p>
              <p>
                <strong>Mercado:</strong> {formData.mercado} ·{" "}
                <strong>Ejercicio:</strong> {formData.ejercicio} ·{" "}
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
                      <td>{item.monto}</td>
                      <td>{item.factorFormateado}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="caja-suma-factores">
              <span>Suma factores</span>
              <strong>{formatearFactor8(sumaFactoresNumero)}</strong>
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