import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { cargarCsvCalificaciones } from "../api/calificaciones";

// Respuesta del backend (POST /calificaciones/carga):
// { total, validas, con_error, confirmado, grabadas?, creadas?, actualizadas?,
//   filas: [{ fila, instrumento, secuencia, estado: "VALIDA"|"ERROR",
//             errores: [{ campo, mensaje }], factores }] }

function mensajeError(error, porDefecto) {
  const status = error?.response?.status;
  const msg = error?.mensajeNormalizado || porDefecto;
  if (status === 401) return `Sesión no válida (401): ${msg}`;
  if (status === 403) return `Acceso denegado (403): ${msg}`;
  if (status === 400) return `Archivo rechazado (400): ${msg}`;
  return msg;
}

export default function CargaMasivaPage() {
  const { corredoraActiva, setAccesoDenegado403 } = useAuth();
  const navigate = useNavigate();
  const inputRef = useRef(null);

  const [archivoActual, setArchivoActual] = useState(null);
  const [preview, setPreview] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [errorApi, setErrorApi] = useState("");

  function resetInput() {
    if (inputRef.current) inputRef.current.value = "";
  }

  function manejarError(error, porDefecto) {
    if (error?.response?.status === 403) {
      setAccesoDenegado403(error?.mensajeNormalizado || porDefecto);
    }
    setErrorApi(mensajeError(error, porDefecto));
  }

  async function manejarArchivo(evento) {
    const archivo = evento.target.files?.[0];
    resetInput();
    if (!archivo) return;

    setArchivoActual(archivo);
    setPreview(null);
    setResultado(null);
    setErrorApi("");
    setEnviando(true);

    try {
      setPreview(await cargarCsvCalificaciones(archivo, false));
    } catch (error) {
      manejarError(error, "Error al previsualizar el archivo CSV.");
    } finally {
      setEnviando(false);
    }
  }

  async function confirmarCarga() {
    if (!archivoActual || !preview?.validas || enviando) return;

    setEnviando(true);
    setErrorApi("");

    try {
      const data = await cargarCsvCalificaciones(archivoActual, true);
      setResultado(data);
      setPreview(null);
      setArchivoActual(null);
    } catch (error) {
      manejarError(error, "No se pudo confirmar la carga masiva.");
    } finally {
      setEnviando(false);
      resetInput();
    }
  }

  const filas = preview?.filas ?? [];
  const filasValidas = filas.filter((f) => f.estado === "VALIDA");
  const filasError = filas.filter((f) => f.estado === "ERROR");
  const totalValidas = preview?.validas ?? 0;
  const totalErrores = preview?.con_error ?? 0;

  return (
    <section className="panel">
      <div className="barra-panel barra-mantenedor">
        <div>
          <span className="indicador" />
          <strong>Carga Masiva de Calificaciones (CSV)</strong>
        </div>
        <span className="etiqueta">{corredoraActiva}</span>
      </div>

      <div className="contenedor-carga-masiva">
        <div className="zona-subida-csv">
          <p className="subtitulo-paso">
            Sube un archivo <strong>.csv</strong> (UTF-8, separador <code>;</code>,
            coma decimal) con estas 39 columnas en orden:{" "}
            <code>
              tipo_carga;ejercicio;mercado;instrumento;fecha_pago;secuencia;
              numero_dividendo;valor_historico;descripcion;c8;c9;…;c37
            </code>
            . <code>tipo_carga</code> es MONTOS o FACTORES, <code>mercado</code> es
            ACN, CFI o FM y <code>fecha_pago</code> usa el formato dd-mm-aaaa.
          </p>
          <label className="boton boton-principal boton-archivo">
            {enviando ? "Procesando..." : "↑ Subir archivo CSV"}
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={manejarArchivo}
              disabled={enviando}
              hidden
            />
          </label>
          {archivoActual && (
            <span className="archivo-seleccionado">Archivo: {archivoActual.name}</span>
          )}
        </div>

        {errorApi && (
          <div className="error-login" role="alert">
            {errorApi}
          </div>
        )}

        {resultado && (
          <div className="mensaje" role="status">
            <span>
              Carga confirmada para {corredoraActiva}: {resultado.grabadas ?? 0}{" "}
              fila(s) guardadas ({resultado.creadas ?? 0} creadas,{" "}
              {resultado.actualizadas ?? 0} actualizadas). Filas con error omitidas:{" "}
              {resultado.con_error ?? 0}.
            </span>
            <button type="button" onClick={() => setResultado(null)} aria-label="Cerrar">
              ×
            </button>
          </div>
        )}

        {preview && (
          <>
            <div className="resumen-carga">
              <span className="badge-ok">Filas válidas: {totalValidas}</span>
              <span className="badge-err">Filas con error: {totalErrores}</span>
            </div>

            {filasError.length > 0 && (
              <div className="bloque-errores-csv">
                <h3>Filas con error</h3>
                <div className="tabla-contenedor">
                  <table>
                    <thead>
                      <tr>
                        <th>Fila</th>
                        <th>Instrumento</th>
                        <th>Campo</th>
                        <th>Motivo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasError.flatMap((f) =>
                        f.errores.map((err, idx) => (
                          <tr key={`${f.fila}-${idx}`}>
                            <td>{f.fila}</td>
                            <td>{f.instrumento || "—"}</td>
                            <td>{err.campo}</td>
                            <td>{err.mensaje}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="bloque-validas-csv">
              <h3>Filas válidas</h3>
              <div className="tabla-contenedor">
                <table>
                  <thead>
                    <tr>
                      <th>Fila</th>
                      <th>Instrumento</th>
                      <th>Secuencia</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filasValidas.map((f) => (
                      <tr key={f.fila}>
                        <td>{f.fila}</td>
                        <td>
                          <strong>{f.instrumento}</strong>
                        </td>
                        <td>{f.secuencia}</td>
                        <td>{f.estado}</td>
                      </tr>
                    ))}
                    {filasValidas.length === 0 && (
                      <tr>
                        <td colSpan="4" className="sin-resultados">
                          No hay filas válidas para previsualizar.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="botones-formulario">
              <button
                type="button"
                className="boton boton-secundario"
                onClick={() => navigate("/mantenedor")}
                disabled={enviando}
              >
                Volver al mantenedor
              </button>
              <button
                type="button"
                className="boton boton-principal"
                onClick={confirmarCarga}
                disabled={enviando || totalValidas === 0}
              >
                {enviando ? "Confirmando..." : "Confirmar"}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
