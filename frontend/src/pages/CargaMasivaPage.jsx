import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { cargarCsvCalificaciones } from "../api/calificaciones";

export default function CargaMasivaPage() {
  const { corredoraActiva, setAccesoDenegado403 } = useAuth();
  const navigate = useNavigate();

  const [archivoActual, setArchivoActual] = useState(null);
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [filasValidas, setFilasValidas] = useState([]);
  const [filasError, setFilasError] = useState([]);
  const [resumenBackend, setResumenBackend] = useState(null);
  const [procesado, setProcesado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [errorApi, setErrorApi] = useState("");

  function extraerListas(respuesta) {
    const validas =
      respuesta?.validas ||
      respuesta?.filasValidas ||
      respuesta?.filas_validas ||
      [];
    const errores =
      respuesta?.errores ||
      respuesta?.filasError ||
      respuesta?.filas_error ||
      [];
    return {
      validas: Array.isArray(validas) ? validas : [],
      errores: Array.isArray(errores) ? errores : [],
    };
  }

  async function manejarArchivo(evento) {
    const archivo = evento.target.files?.[0];
    evento.target.value = "";
    if (!archivo) return;

    setArchivoActual(archivo);
    setNombreArchivo(archivo.name);
    setMensaje("");
    setErrorApi("");
    setEnviando(true);

    try {
      const data = await cargarCsvCalificaciones(archivo, false);
      const { validas, errores } = extraerListas(data);
      setFilasValidas(validas);
      setFilasError(errores);
      setResumenBackend(data);
      setProcesado(true);
    } catch (error) {
      const msg =
        error?.mensajeNormalizado || "Error al previsualizar el archivo CSV.";
      if (error?.response?.status === 403) {
        setAccesoDenegado403(msg);
      }
      setErrorApi(msg);
      setProcesado(false);
    } finally {
      setEnviando(false);
    }
  }

  async function confirmarCarga() {
    if (!archivoActual || filasValidas.length === 0 || enviando) {
      setMensaje("No hay filas válidas para confirmar.");
      return;
    }

    setEnviando(true);
    setErrorApi("");

    try {
      const data = await cargarCsvCalificaciones(archivoActual, true);
      const grabadas =
        data?.grabadas ??
        data?.creadas ??
        data?.actualizadas ??
        filasValidas.length;
      navigate("/mantenedor", {
        state: {
          mensajeExito: `Carga masiva confirmada: ${grabadas} fila(s) procesadas para ${corredoraActiva}.`,
        },
      });
    } catch (error) {
      const msg =
        error?.mensajeNormalizado || "No se pudo confirmar la carga masiva.";
      if (error?.response?.status === 403) {
        setAccesoDenegado403(msg);
      }
      setErrorApi(msg);
    } finally {
      setEnviando(false);
    }
  }

  const totalValidas = resumenBackend?.totalValidas ?? filasValidas.length;
  const totalErrores = resumenBackend?.totalErrores ?? filasError.length;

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
            Sube un archivo <strong>.csv</strong> con columnas:{" "}
            <code>
              ejercicio, mercado, instrumento, fechaPago, descripcion, secuencia,
              isfut, monto
            </code>
            .
          </p>
          <label className="boton boton-principal boton-archivo">
            {enviando ? "Procesando..." : "↑ Subir archivo CSV"}
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={manejarArchivo}
              disabled={enviando}
              hidden
            />
          </label>
          {nombreArchivo && (
            <span className="archivo-seleccionado">Archivo: {nombreArchivo}</span>
          )}
        </div>

        {errorApi && (
          <div className="error-login" role="alert">
            {errorApi}
          </div>
        )}

        {procesado && (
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
                        <th>Columna</th>
                        <th>Motivo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filasError.map((err, idx) => (
                        <tr key={`${err.fila ?? idx}-${err.columna ?? idx}-${idx}`}>
                          <td>{err.fila ?? err.numeroFila ?? "—"}</td>
                          <td>{err.columna ?? "—"}</td>
                          <td>{err.motivo ?? err.error ?? err.detalle ?? "Error"}</td>
                        </tr>
                      ))}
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
                      <th>Ejercicio</th>
                      <th>Mercado</th>
                      <th>Instrumento</th>
                      <th>Secuencia</th>
                      <th>ISFUT</th>
                      <th>Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filasValidas.map((fila, idx) => (
                      <tr key={`${fila.numeroFila ?? fila.fila ?? idx}`}>
                        <td>{fila.numeroFila ?? fila.fila ?? idx + 1}</td>
                        <td>{fila.ejercicio}</td>
                        <td>{fila.mercado}</td>
                        <td>
                          <strong>{fila.instrumento}</strong>
                        </td>
                        <td>{fila.secuencia}</td>
                        <td>{fila.isfut}</td>
                        <td>{fila.monto}</td>
                      </tr>
                    ))}
                    {filasValidas.length === 0 && (
                      <tr>
                        <td colSpan="7" className="sin-resultados">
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
                disabled={enviando || filasValidas.length === 0}
              >
                {enviando ? "Confirmando..." : "Confirmar"}
              </button>
            </div>
          </>
        )}

        {mensaje && (
          <div className="mensaje" role="status">
            <span>{mensaje}</span>
            <button
              type="button"
              onClick={() => setMensaje("")}
              aria-label="Cerrar"
            >
              ×
            </button>
          </div>
        )}
      </div>
    </section>
  );
}