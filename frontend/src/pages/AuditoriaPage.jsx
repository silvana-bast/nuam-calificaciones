import { useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";

const REGISTROS_AUDITORIA_MOCK = [
  {
    id: 1,
    fecha: "2025-11-20",
    hora: "14:32:10",
    usuario: "operador.pacifico",
    corredora: "Corredora Pacífico SpA",
    instrumento: "COPEC",
    accion: "CREAR_AJUSTE",
    detalle: "Creación de ajuste sobre calificación oficial sec. 10450",
  },
  {
    id: 2,
    fecha: "2025-11-21",
    hora: "09:15:44",
    usuario: "operador.pacifico",
    corredora: "Corredora Pacífico SpA",
    instrumento: "SQM-B",
    accion: "EDITAR",
    detalle: "Actualización de montos columnas 8 a 19",
  },
  {
    id: 3,
    fecha: "2025-11-22",
    hora: "11:05:19",
    usuario: "admin.pacifico",
    corredora: "Corredora Pacífico SpA",
    instrumento: "CFI XYZ",
    accion: "CARGA_MASIVA",
    detalle: "Importación de lote CSV con validación de filas",
  },
  {
    id: 4,
    fecha: "2025-11-22",
    hora: "16:40:02",
    usuario: "operador.andina",
    corredora: "Inversiones Andina S.A.",
    instrumento: "FALABELLA",
    accion: "ELIMINAR",
    detalle: "Eliminación de borrador sec. 20910",
  },
];

export default function AuditoriaPage() {
  const { corredoraActiva } = useAuth();

  const [fechaFiltro, setFechaFiltro] = useState("");
  const [instrumentoFiltro, setInstrumentoFiltro] = useState("");
  const [accionFiltro, setAccionFiltro] = useState("Todas");

  const registrosFiltrados = useMemo(() => {
    return REGISTROS_AUDITORIA_MOCK.filter((item) => {
      const mismaCorredora = item.corredora === corredoraActiva;
      const coincideFecha = !fechaFiltro || item.fecha === fechaFiltro;
      const coincideInstrumento =
        !instrumentoFiltro.trim() ||
        item.instrumento
          .toLowerCase()
          .includes(instrumentoFiltro.trim().toLowerCase());
      const coincideAccion =
        accionFiltro === "Todas" || item.accion === accionFiltro;

      return (
        mismaCorredora &&
        coincideFecha &&
        coincideInstrumento &&
        coincideAccion
      );
    });
  }, [corredoraActiva, fechaFiltro, instrumentoFiltro, accionFiltro]);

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
            <option value="EDITAR">EDITAR</option>
            <option value="CREAR_AJUSTE">CREAR_AJUSTE</option>
            <option value="ELIMINAR">ELIMINAR</option>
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
            {registrosFiltrados.map((reg) => (
              <tr key={reg.id}>
                <td>{reg.fecha}</td>
                <td>{reg.hora}</td>
                <td>{reg.usuario}</td>
                <td><strong>{reg.instrumento}</strong></td>
                <td><span className="etiqueta-accion">{reg.accion}</span></td>
                <td>{reg.detalle}</td>
              </tr>
            ))}
            {registrosFiltrados.length === 0 && (
              <tr>
                <td colSpan="6" className="sin-resultados">
                  No se encontraron registros de auditoría para los filtros seleccionados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}