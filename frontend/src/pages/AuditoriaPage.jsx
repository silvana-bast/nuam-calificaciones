import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { listarAuditoria } from "../api/auditoria";

function separarFechaHora(fechaRaw) {
  if (!fechaRaw) return { fecha: "—", hora: "—" };
  const texto = String(fechaRaw);
  if (texto.includes("T")) {
    const [f, h] = texto.split("T");
    return { fecha: f, hora: h.replace("Z", "").slice(0, 8) };
  }
  const partes = texto.split(" ");
  return {
    fecha: partes[0] || texto,
    hora: (partes[1] || "—").slice(0, 8),
  };
}

export default function AuditoriaPage() {
  const { corredoraActiva, setAccesoDenegado403 } = useAuth();

  const [registros, setRegistros] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [errorApi, setErrorApi] = useState("");
  const [fechaFiltro, setFechaFiltro] = useState("");
  const [instrumentoFiltro, setInstrumentoFiltro] = useState("");
  const [accionFiltro, setAccionFiltro] = useState("Todas");

  const cargarAuditoria = useCallback(async () => {
    setCargando(true);
    setErrorApi("");
    try {
      const accionParam = accionFiltro === "Todas" ? "" : accionFiltro;
      const data = await listarAuditoria(accionParam);
      setRegistros(data);
    } catch (error) {
      const msg =
        error?.mensajeNormalizado || "No se pudo cargar la auditoría.";
      if (error?.response?.status === 403) {
        setAccesoDenegado403(msg);
      }
      setErrorApi(msg);
    } finally {
      setCargando(false);
    }
  }, [accionFiltro, setAccesoDenegado403]);

  useEffect(() => {
    cargarAuditoria();
  }, [cargarAuditoria]);

  const registrosFiltrados = useMemo(() => {
    return registros.filter((item) => {
      const { fecha } = separarFechaHora(item.fecha);
      const coincideFecha = !fechaFiltro || fecha === fechaFiltro;
      const inst = String(item.instrumento || "").toLowerCase();
      const coincideInstrumento =
        !instrumentoFiltro.trim() ||
        inst.includes(instrumentoFiltro.trim().toLowerCase());

      return coincideFecha && coincideInstrumento;
    });
  }, [registros, fechaFiltro, instrumentoFiltro]);

  function limpiarFiltros() {
    setFechaFiltro("");
    setInstrumentoFiltro("");
    setAccionFiltro("Todas");
  }

  return (
    <section className="panel">
      <div className="barra-panel barra-mantenedor">
        <div>
          <span className="indicador" />
          <strong>Auditoría de Calificaciones Tributarias</strong>
        </div>
        <span className="etiqueta">{corredoraActiva}</span>
      </div>

      <div className="filtros filtros-auditoria">
        <label>
          Fecha
          <input
            type="date"
            value={fechaFiltro}
            onChange={(e) => setFechaFiltro(e.target.value)}
          />
        </label>

        <label>
          Instrumento
          <input
            type="text"
            value={instrumentoFiltro}
            onChange={(e) => setInstrumentoFiltro(e.target.value)}
            placeholder="Ej.: COPEC"
          />
        </label>

        <label>
          Acción
          <select
            value={accionFiltro}
            onChange={(e) => setAccionFiltro(e.target.value)}
          >
            <option value="Todas">Todas las acciones</option>
            <option value="CREAR">CREAR</option>
            <option value="MODIFICAR">MODIFICAR</option>
            <option value="ELIMINAR">ELIMINAR</option>
            <option value="ACCESO_DENEGADO">ACCESO_DENEGADO</option>
            <option value="CARGA_MASIVA">CARGA_MASIVA</option>
          </select>
        </label>

        <div className="acciones-filtro">
          <button
            type="button"
            className="boton boton-secundario"
            onClick={limpiarFiltros}
          >
            Limpiar filtros
          </button>
        </div>
      </div>

      <div className="resumen">
        <span>Eventos registrados</span>
        <strong>{registrosFiltrados.length} registros</strong>
      </div>

      {cargando ? (
        <p className="sin-resultados" role="status">
          Cargando auditoría...
        </p>
      ) : errorApi ? (
        <p className="sin-resultados" role="alert">
          {errorApi}
        </p>
      ) : (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Hora</th>
                <th>Usuario</th>
                <th>Instrumento</th>
                <th>Acción</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {registrosFiltrados.map((reg) => {
                const { fecha, hora } = separarFechaHora(reg.fecha);
                const detalleTexto =
                  typeof reg.detalle === "object" && reg.detalle !== null
                    ? reg.detalle.motivo || JSON.stringify(reg.detalle)
                    : reg.detalle || "—";

                return (
                  <tr key={reg.id}>
                    <td>{fecha}</td>
                    <td>{hora}</td>
                    <td>{reg.usuario || "—"}</td>
                    <td>
                      <strong>{reg.instrumento || "—"}</strong>
                    </td>
                    <td>
                      <span className="etiqueta-accion">{reg.accion}</span>
                    </td>
                    <td>{detalleTexto}</td>
                  </tr>
                );
              })}
              {registrosFiltrados.length === 0 && (
                <tr>
                  <td colSpan="6" className="sin-resultados">
                    No se encontraron registros de auditoría para los filtros
                    seleccionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}