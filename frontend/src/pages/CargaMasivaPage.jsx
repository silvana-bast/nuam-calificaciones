import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function detectarPatronPeligroso(texto) {
  const valor = String(texto || "").trim();
  if (/^[=+\-@]/.test(valor)) {
    return "Posible inyección de fórmula en planilla (=CMD / fórmula)";
  }
  if (/('|\bOR\b\s+\d+\s*=\s*\d+|;\s*DROP\b|--)/i.test(valor)) {
    return "Patrón sospechoso de inyección SQL (' OR 1=1)";
  }
  if (/<script\b|javascript:/i.test(valor)) {
    return "Contenido potencialmente malicioso (<script>)";
  }
  return "";
}

function analizarCsv(contenidoTexto) {
  const lineas = contenidoTexto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lineas.length === 0) {
    return { validas: [], errores: [] };
  }

  const separador = lineas[0].includes(";") ? ";" : ",";
  const columnasEsperadas = [
    "ejercicio",
    "mercado",
    "instrumento",
    "fechaPago",
    "descripcion",
    "secuencia",
    "isfut",
    "monto",
  ];

  const primeraMinuscula = lineas[0].toLowerCase();
  const tieneEncabezado =
    primeraMinuscula.includes("instrumento") ||
    primeraMinuscula.includes("secuencia");
  const inicioDatos = tieneEncabezado ? 1 : 0;

  const validas = [];
  const errores = [];

  for (let i = inicioDatos; i < lineas.length; i += 1) {
    const numeroFila = i + 1;
    const celdas = lineas[i].split(separador).map((c) => c.trim());

    const filaObj = {
      numeroFila,
      ejercicio: celdas[0] || "2025",
      mercado: celdas[1] || "Acciones",
      instrumento: celdas[2] || "",
      fechaPago: celdas[3] || "",
      descripcion: celdas[4] || "",
      secuencia: celdas[5] || "",
      isfut: celdas[6] || "No",
      monto: celdas[7] || "0",
    };

    const motivosFila = [];

    columnasEsperadas.forEach((col, idx) => {
      const val = celdas[idx] ?? "";
      const peligro = detectarPatronPeligroso(val);
      if (peligro) {
        motivosFila.push({
          fila: numeroFila,
          columna: col,
          motivo: peligro,
        });
      }
    });

    if (!filaObj.instrumento) {
      motivosFila.push({
        fila: numeroFila,
        columna: "instrumento",
        motivo: "El instrumento es obligatorio",
      });
    }

    const secNum = Number(filaObj.secuencia);
    if (!filaObj.secuencia || Number.isNaN(secNum) || secNum <= 10000) {
      motivosFila.push({
        fila: numeroFila,
        columna: "secuencia",
        motivo: "La secuencia debe ser mayor a 10.000",
      });
    }

    const montoNum = Number(String(filaObj.monto).replace(",", "."));
    if (Number.isNaN(montoNum) || montoNum < 0) {
      motivosFila.push({
        fila: numeroFila,
        columna: "monto",
        motivo: "Monto numérico inválido",
      });
    }

    if (motivosFila.length > 0) {
      errores.push(...motivosFila);
    } else {
      validas.push(filaObj);
    }
  }

  return { validas, errores };
}

export default function CargaMasivaPage() {
  const { corredoraActiva } = useAuth();
  const navigate = useNavigate();

  const [nombreArchivo, setNombreArchivo] = useState("");
  const [filasValidas, setFilasValidas] = useState([]);
  const [filasError, setFilasError] = useState([]);
  const [procesado, setProcesado] = useState(false);
  const [mensaje, setMensaje] = useState("");

  function manejarArchivo(evento) {
    const archivo = evento.target.files?.[0];
    if (!archivo) return;

    setNombreArchivo(archivo.name);
    setMensaje("");

    const lector = new FileReader();
    lector.onload = (e) => {
      const texto = String(e.target?.result || "");
      const { validas, errores } = analizarCsv(texto);
      setFilasValidas(validas);
      setFilasError(errores);
      setProcesado(true);
    };
    lector.readAsText(archivo, "UTF-8");
    evento.target.value = "";
  }

  function confirmarCarga() {
    if (filasValidas.length === 0) {
      setMensaje("No hay filas válidas para confirmar.");
      return;
    }

    navigate("/mantenedor", {
      state: {
        mensajeExito: `Carga masiva confirmada: ${filasValidas.length} fila(s) válidas importadas para ${corredoraActiva}.`,
      },
    });
  }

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
            Sube un archivo <strong>.csv</strong> con columnas: <code>ejercicio, mercado, instrumento, fechaPago, descripcion, secuencia, isfut, monto</code>.
          </p>
          <label className="boton boton-principal boton-archivo">
            ↑ Subir archivo CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={manejarArchivo}
              hidden
            />
          </label>
          {nombreArchivo && (
            <span className="archivo-seleccionado">Archivo: {nombreArchivo}</span>
          )}
        </div>

        {procesado && (
          <>
            <div className="resumen-carga">
              <span className="badge-ok">Filas válidas: {filasValidas.length}</span>
              <span className="badge-err">Filas con error: {filasError.length}</span>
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
                        <tr key={`${err.fila}-${err.columna}-${idx}`}>
                          <td>{err.fila}</td>
                          <td>{err.columna}</td>
                          <td>{err.motivo}</td>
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
                    {filasValidas.map((fila) => (
                      <tr key={fila.numeroFila}>
                        <td>{fila.numeroFila}</td>
                        <td>{fila.ejercicio}</td>
                        <td>{fila.mercado}</td>
                        <td><strong>{fila.instrumento}</strong></td>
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
              >
                Volver al mantenedor
              </button>
              <button
                type="button"
                className="boton boton-principal"
                onClick={confirmarCarga}
                disabled={filasValidas.length === 0}
              >
                Confirmar
              </button>
            </div>
          </>
        )}

        {mensaje && (
          <div className="mensaje" role="status">
            <span>{mensaje}</span>
            <button type="button" onClick={() => setMensaje("")} aria-label="Cerrar">
              ×
            </button>
          </div>
        )}
      </div>
    </section>
  );
}