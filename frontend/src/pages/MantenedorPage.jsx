import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { obtenerCalificaciones } from "../services/calificacionesService";
import {
  esCalificacionOficial,
  formatearFactor8,
  formatearSumaFactores,
  normalizarOrigen,
} from "../utils/formatters";

export default function MantenedorPage() {
  const {
    token,
    corredoraActiva,
    permisos,
    setAccesoDenegado403,
    cerrarSesion,
  } = useAuth();
  const navigate = useNavigate();

  const [filas, setFilas] = useState([]);
  const [grillaVaciada, setGrillaVaciada] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [mercado, setMercado] = useState("Acciones");
  const [origenFiltro, setOrigenFiltro] = useState("Todos");
  const [periodo, setPeriodo] = useState("2025");
  const [busqueda, setBusqueda] = useState("");
  const [mensaje, setMensaje] = useState("");

  useEffect(() => {
    let activo = true;

    async function cargar() {
      setCargando(true);
      setGrillaVaciada(false);
      setMensaje("");
      try {
        const data = await obtenerCalificaciones({ token, corredoraActiva });
        if (!activo) return;
        setFilas(data);
      } catch (error) {
        if (!activo) return;
        if (error?.status === 403) {
          setAccesoDenegado403(true);
          setMensaje("Acceso denegado");
          return;
        }
        if (error?.status === 401) {
          await cerrarSesion();
          navigate("/login", { replace: true });
          return;
        }
        setMensaje("No se pudieron cargar las calificaciones.");
      } finally {
        if (activo) setCargando(false);
      }
    }

    cargar();
    return () => {
      activo = false;
    };
  }, [token, corredoraActiva, navigate, setAccesoDenegado403, cerrarSesion]);

  const resultados = useMemo(() => {
    if (grillaVaciada) return [];

    return filas.filter((fila) => {
      const coincideMercado =
        mercado === "Todos" || fila.mercado === mercado;
      const coincidePeriodo =
        periodo === "Todos" || String(fila.ejercicio) === periodo;
      const infoOrigen = normalizarOrigen(fila.origen);
      const coincideOrigen =
        origenFiltro === "Todos" ||
        infoOrigen.etiqueta.toLowerCase() === origenFiltro.toLowerCase() ||
        String(fila.origen).toLowerCase() === origenFiltro.toLowerCase();
      const texto = busqueda.trim().toLowerCase();
      const coincideBusqueda =
        !texto ||
        String(fila.instrumento || "").toLowerCase().includes(texto) ||
        String(fila.descripcion || "").toLowerCase().includes(texto);

      return (
        coincideMercado &&
        coincidePeriodo &&
        coincideOrigen &&
        coincideBusqueda
      );
    });
  }, [filas, grillaVaciada, mercado, origenFiltro, periodo, busqueda]);

  function limpiarGrilla() {
    setGrillaVaciada(true);
    setBusqueda("");
    setOrigenFiltro("Todos");
    setMensaje("Grilla vaciada.");
  }

  function restablecerFiltros() {
    setGrillaVaciada(false);
    setMercado("Acciones");
    setOrigenFiltro("Todos");
    setPeriodo("2025");
    setBusqueda("");
    setMensaje("");
  }

  function handleEditarOCrearAjuste(fila) {
    if (esCalificacionOficial(fila)) {
      navigate(`/ingreso/${fila.id}?modo=ajuste`, { state: { registro: fila } });
      return;
    }

    if (!permisos.puedeEditar) {
      setMensaje("Acceso denegado: tu rol no puede editar calificaciones.");
      return;
    }

    navigate(`/ingreso/${fila.id}`, { state: { registro: fila } });
  }

  function handleEliminar(fila) {
    if (!permisos.puedeEliminar) {
      setMensaje("Acceso denegado: tu rol no puede eliminar calificaciones.");
      return;
    }

    const ok = window.confirm(
      `¿Deseas eliminar la calificación de ${fila.instrumento} (secuencia ${fila.secuencia})?`
    );
    if (!ok) return;

    setFilas((prev) => prev.filter((item) => item.id !== fila.id));
    setMensaje(`Calificación ${fila.instrumento} eliminada.`);
  }

  return (
    <section className="panel">
      <div className="barra-panel barra-mantenedor">
        <div>
          <span className="indicador" />
          <strong>Mantenedor de Calificaciones Tributarias</strong>
        </div>

        <div className="barra-acciones-derecha">
          {permisos.puedeIngresar && (
            <button
              type="button"
              className="boton boton-principal"
              onClick={() => navigate("/ingreso")}
            >
              + Ingresar calificación
            </button>
          )}
        </div>
      </div>

      <div className="filtros">
        <label>
          Mercado
          <select value={mercado} onChange={(e) => setMercado(e.target.value)}>
            <option value="Acciones">Acciones</option>
            <option value="CFI">CFI</option>
            <option value="Fondos mutuos">Fondos mutuos</option>
            <option value="Todos">Todos los mercados</option>
          </select>
        </label>

        <label>
          Origen
          <select
            value={origenFiltro}
            onChange={(e) => setOrigenFiltro(e.target.value)}
          >
            <option value="Todos">Todos los orígenes</option>
            <option value="Bolsa">Bolsa</option>
            <option value="Manual">Manual</option>
            <option value="Archivo">Archivo</option>
          </select>
        </label>

        <label>
          Período
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            <option value="2025">2025</option>
            <option value="2024">2024</option>
            <option value="Todos">Todos los períodos</option>
          </select>
        </label>

        <label className="campo-busqueda">
          Buscar instrumento o descripción
          <input
            value={busqueda}
            onChange={(e) => {
              setGrillaVaciada(false);
              setBusqueda(e.target.value);
            }}
            placeholder="Ej.: COPEC"
          />
        </label>

        <div className="acciones-filtro">
          <button
            type="button"
            className="boton boton-principal"
            onClick={() => {
              setGrillaVaciada(false);
              setMensaje(`${resultados.length} calificación(es) encontrada(s).`);
            }}
          >
            Buscar
          </button>
          <button
            type="button"
            className="boton boton-secundario"
            onClick={limpiarGrilla}
          >
            Limpiar
          </button>
        </div>
      </div>

      <div className="resumen">
        <span>Corredora: {corredoraActiva}</span>
        <strong>{resultados.length} registros</strong>
      </div>

      {cargando ? (
        <p className="sin-resultados" role="status">
          Cargando calificaciones...
        </p>
      ) : resultados.length === 0 ? (
        <div className="estado-vacio">
          <p className="sin-resultados">No se encontraron calificaciones</p>
          <button
            type="button"
            className="boton boton-secundario"
            onClick={restablecerFiltros}
          >
            Restablecer filtros
          </button>
        </div>
      ) : (
        <>
          {/* Vista tabla (escritorio >= 768px) */}
          <div className="tabla-contenedor vista-escritorio">
            <table>
              <thead>
                <tr>
                  <th>Ejercicio</th>
                  <th>Instrumento</th>
                  <th>Fecha pago</th>
                  <th>Descripción</th>
                  <th>Sec. evento</th>
                  <th>ISFUT</th>
                  <th>Origen</th>
                  <th>Estado</th>
                  <th>Factor act.</th>
                  <th>Suma factores</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {resultados.map((fila) => {
                  const infoOrigen = normalizarOrigen(fila.origen);
                  const oficial = esCalificacionOficial(fila);

                  return (
                    <tr key={fila.id}>
                      <td>{fila.ejercicio}</td>
                      <td>
                        <strong>{fila.instrumento}</strong>
                      </td>
                      <td>{fila.fechaPago}</td>
                      <td>{fila.descripcion}</td>
                      <td>{fila.secuencia}</td>
                      <td>{fila.isfut}</td>
                      <td>
                        <span className={`origen origen-${infoOrigen.variante}`}>
                          {infoOrigen.etiqueta}
                        </span>
                      </td>
                      <td>
                        {oficial ? (
                          <span className="etiqueta-oficial" title="Calificación oficial">
                            🔒 Oficial
                          </span>
                        ) : (
                          <span className="etiqueta-borrador">Borrador</span>
                        )}
                      </td>
                      <td>{formatearFactor8(fila.factor)}</td>
                      <td>
                        <strong>{formatearSumaFactores(fila)}</strong>
                      </td>
                      <td className="celda-acciones">
                        {oficial ? (
                          permisos.puedeCrearAjuste && (
                            <button
                              type="button"
                              className="boton boton-secundario boton-sm"
                              onClick={() => handleEditarOCrearAjuste(fila)}
                            >
                              Crear ajuste
                            </button>
                          )
                        ) : (
                          permisos.puedeEditar && (
                            <button
                              type="button"
                              className="boton boton-secundario boton-sm"
                              onClick={() => handleEditarOCrearAjuste(fila)}
                            >
                              Editar
                            </button>
                          )
                        )}

                        {permisos.puedeEliminar && (
                          <button
                            type="button"
                            className="boton boton-peligro boton-sm"
                            onClick={() => handleEliminar(fila)}
                          >
                            Eliminar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Vista tarjetas (< 768px) */}
          <div className="vista-tarjetas">
            {resultados.map((fila) => {
              const infoOrigen = normalizarOrigen(fila.origen);
              const oficial = esCalificacionOficial(fila);

              return (
                <article key={fila.id} className="tarjeta-calificacion">
                  <div className="tarjeta-cabecera">
                    <div>
                      <strong>{fila.instrumento}</strong>
                      <span className="tarjeta-sub">
                        {" "}
                        · Sec. {fila.secuencia} · {fila.ejercicio}
                      </span>
                    </div>
                    <span className={`origen origen-${infoOrigen.variante}`}>
                      {infoOrigen.etiqueta}
                    </span>
                  </div>

                  <p className="tarjeta-desc">{fila.descripcion}</p>

                  <div className="tarjeta-meta">
                    <span>
                      <strong>Fecha pago:</strong> {fila.fechaPago}
                    </span>
                    <span>
                      <strong>ISFUT:</strong> {fila.isfut}
                    </span>
                    <span>
                      <strong>Estado:</strong>{" "}
                      {oficial ? "🔒 Oficial" : "Borrador"}
                    </span>
                    <span>
                      <strong>Suma factores:</strong>{" "}
                      {formatearSumaFactores(fila)}
                    </span>
                  </div>

                  <div className="tarjeta-acciones">
                    {oficial ? (
                      permisos.puedeCrearAjuste && (
                        <button
                          type="button"
                          className="boton boton-secundario boton-sm"
                          onClick={() => handleEditarOCrearAjuste(fila)}
                        >
                          Crear ajuste
                        </button>
                      )
                    ) : (
                      permisos.puedeEditar && (
                        <button
                          type="button"
                          className="boton boton-secundario boton-sm"
                          onClick={() => handleEditarOCrearAjuste(fila)}
                        >
                          Editar
                        </button>
                      )
                    )}

                    {permisos.puedeEliminar && (
                      <button
                        type="button"
                        className="boton boton-peligro boton-sm"
                        onClick={() => handleEliminar(fila)}
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {mensaje && (
        <div className="mensaje" role="status">
          <span>{mensaje}</span>
          <button
            type="button"
            onClick={() => setMensaje("")}
            aria-label="Cerrar mensaje"
          >
            ×
          </button>
        </div>
      )}
    </section>
  );
}