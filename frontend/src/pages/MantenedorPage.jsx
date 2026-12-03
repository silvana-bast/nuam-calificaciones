import { Fragment, useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  eliminarCalificacion,
  listarCalificaciones,
} from "../api/calificaciones";
import {
  MERCADOS,
  esCalificacionOficial,
  etiquetaMercado,
  formatearFactor8,
  formatearMonto,
  formatearSumaFactores,
  normalizarOrigen,
  obtenerFactorPrincipal,
} from "../utils/formatters";

const FILTROS_INICIALES = {
  mercado: "Todos",
  origen: "Todos",
  periodo: "Todos",
  busqueda: "",
};

function periodosDisponibles() {
  const actual = new Date().getFullYear();
  return [actual + 1, actual, actual - 1, actual - 2].map(String);
}

function columnasOrdenadas(fila) {
  const claves = new Set([
    ...Object.keys(fila?.factores || {}),
    ...Object.keys(fila?.montos || {}),
  ]);
  return [...claves].sort(
    (a, b) => Number(a.replace(/\D+/g, "")) - Number(b.replace(/\D+/g, ""))
  );
}

export default function MantenedorPage() {
  const {
    token,
    corredora,
    corredoraActiva,
    permisos,
    setAccesoDenegado403,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtros, setFiltros] = useState(FILTROS_INICIALES);
  // La búsqueda de texto se aplica con «Buscar» o Enter, no en cada tecla.
  const [busquedaAplicada, setBusquedaAplicada] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [errorCarga, setErrorCarga] = useState("");
  const [expandida, setExpandida] = useState(null);

  // Mensaje de éxito al volver desde el formulario de ingreso/edición.
  useEffect(() => {
    const exito = location.state?.mensajeExito;
    if (exito) {
      setMensaje(exito);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    setErrorCarga("");
    try {
      const data = await listarCalificaciones({
        ejercicio: filtros.periodo !== "Todos" ? filtros.periodo : "",
        mercado: filtros.mercado !== "Todos" ? filtros.mercado : "",
        origen: filtros.origen !== "Todos" ? filtros.origen : "",
        q: busquedaAplicada.trim(),
      });
      setFilas(data);
    } catch (error) {
      const status = error?.response?.status;
      const msgError =
        error?.mensajeNormalizado || "No se pudieron cargar las calificaciones.";
      if (status === 403) setAccesoDenegado403(msgError);
      setFilas([]);
      setErrorCarga(msgError);
    } finally {
      setCargando(false);
    }
  }, [filtros.periodo, filtros.mercado, filtros.origen, busquedaAplicada, setAccesoDenegado403]);

  useEffect(() => {
    if (!token) return;
    cargarDatos();
  }, [token, cargarDatos]);

  function cambiarFiltro(campo, valor) {
    setFiltros((prev) => ({ ...prev, [campo]: valor }));
  }

  function buscar(evento) {
    evento?.preventDefault();
    if (filtros.busqueda !== busquedaAplicada) {
      setBusquedaAplicada(filtros.busqueda);
    } else {
      cargarDatos();
    }
  }

  function restablecerFiltros() {
    setFiltros(FILTROS_INICIALES);
    setBusquedaAplicada("");
    setMensaje("");
    setErrorCarga("");
  }

  // Un corredor solo edita/elimina SUS calificaciones; las oficiales nunca.
  function esPropia(fila) {
    return (
      !esCalificacionOficial(fila) &&
      corredora?.id !== undefined &&
      fila.corredoraId === corredora.id
    );
  }

  function handleEditar(fila) {
    navigate(`/ingreso/${fila.id}`, { state: { registro: fila } });
  }

  function handleCrearAjuste(fila) {
    navigate(`/ingreso/${fila.id}?modo=ajuste`, { state: { registro: fila } });
  }

  async function handleEliminar(fila) {
    const ok = window.confirm(
      `¿Deseas eliminar la calificación de ${fila.instrumento} (secuencia ${fila.secuencia})?`
    );
    if (!ok) return;

    try {
      await eliminarCalificacion(fila.id);
      setMensaje(`Calificación ${fila.instrumento} eliminada.`);
      await cargarDatos();
    } catch (error) {
      const status = error?.response?.status;
      const msgError =
        error?.mensajeNormalizado || "No se pudo eliminar la calificación.";
      if (status === 403) setAccesoDenegado403(msgError);
      setMensaje(`Error: ${msgError}`);
    }
  }

  function botonesAcciones(fila) {
    const oficial = esCalificacionOficial(fila);
    return (
      <>
        <button
          type="button"
          className="boton boton-secundario boton-sm"
          onClick={() => setExpandida(expandida === fila.id ? null : fila.id)}
        >
          {expandida === fila.id ? "Ocultar" : "Detalle"}
        </button>
        {oficial && permisos.puedeCrearAjuste && (
          <button
            type="button"
            className="boton boton-secundario boton-sm"
            onClick={() => handleCrearAjuste(fila)}
          >
            Crear ajuste
          </button>
        )}
        {esPropia(fila) && permisos.puedeEditar && (
          <button
            type="button"
            className="boton boton-secundario boton-sm"
            onClick={() => handleEditar(fila)}
          >
            Editar
          </button>
        )}
        {esPropia(fila) && permisos.puedeEliminar && (
          <button
            type="button"
            className="boton boton-peligro boton-sm"
            onClick={() => handleEliminar(fila)}
          >
            Eliminar
          </button>
        )}
      </>
    );
  }

  function tablaDetalle(fila) {
    const columnas = columnasOrdenadas(fila);
    return (
      <table>
        <thead>
          <tr>
            <th>Columna</th>
            <th>Monto</th>
            <th>Factor</th>
          </tr>
        </thead>
        <tbody>
          {columnas.map((col) => (
            <tr key={col}>
              <td>{col.replace("col", "Columna ")}</td>
              <td>{formatearMonto(fila.montos?.[col])}</td>
              <td>{formatearFactor8(fila.factores?.[col])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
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

      <form className="filtros" onSubmit={buscar}>
        <label>
          Mercado
          <select
            value={filtros.mercado}
            onChange={(e) => cambiarFiltro("mercado", e.target.value)}
          >
            <option value="Todos">Todos los mercados</option>
            {MERCADOS.map((m) => (
              <option key={m.valor} value={m.valor}>
                {m.etiqueta}
              </option>
            ))}
          </select>
        </label>

        <label>
          Origen
          <select
            value={filtros.origen}
            onChange={(e) => cambiarFiltro("origen", e.target.value)}
          >
            <option value="Todos">Todos los orígenes</option>
            <option value="Bolsa">Bolsa</option>
            <option value="Manual">Manual</option>
            <option value="Archivo">Archivo</option>
          </select>
        </label>

        <label>
          Período
          <select
            value={filtros.periodo}
            onChange={(e) => cambiarFiltro("periodo", e.target.value)}
          >
            <option value="Todos">Todos los períodos</option>
            {periodosDisponibles().map((anio) => (
              <option key={anio} value={anio}>
                {anio}
              </option>
            ))}
          </select>
        </label>

        <label className="campo-busqueda">
          Buscar instrumento o descripción
          <input
            value={filtros.busqueda}
            onChange={(e) => cambiarFiltro("busqueda", e.target.value)}
            placeholder="Ej.: COPEC"
          />
        </label>

        <div className="acciones-filtro">
          <button type="submit" className="boton boton-principal">
            Buscar
          </button>
          <button
            type="button"
            className="boton boton-secundario"
            onClick={restablecerFiltros}
          >
            Limpiar
          </button>
        </div>
      </form>

      {mensaje && (
        <div
          className={mensaje.startsWith("Error") ? "mensaje mensaje-error" : "mensaje"}
          role="status"
        >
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

      <div className="resumen">
        <span>Corredora: {corredoraActiva}</span>
        <strong>{filas.length} registros</strong>
      </div>

      {cargando ? (
        <p className="sin-resultados" role="status">
          Cargando calificaciones...
        </p>
      ) : errorCarga ? (
        <div className="estado-vacio">
          <p className="sin-resultados" role="alert">
            {errorCarga}
          </p>
          <button
            type="button"
            className="boton boton-secundario"
            onClick={cargarDatos}
          >
            Reintentar
          </button>
        </div>
      ) : filas.length === 0 ? (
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
          <div className="tabla-contenedor vista-escritorio">
            <table>
              <thead>
                <tr>
                  <th>Ejercicio</th>
                  <th>Mercado</th>
                  <th>Instrumento</th>
                  <th>Fecha pago</th>
                  <th>Descripción</th>
                  <th>Sec. evento</th>
                  <th>ISFUT</th>
                  <th>Origen</th>
                  <th>Estado</th>
                  <th>Factor col. 8</th>
                  <th>Suma factores</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((fila) => {
                  const infoOrigen = normalizarOrigen(fila.origen);
                  const oficial = esCalificacionOficial(fila);

                  return (
                    <Fragment key={fila.id}>
                      <tr>
                        <td>{fila.ejercicio}</td>
                        <td>{etiquetaMercado(fila.mercado)}</td>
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
                            <span className="etiqueta-borrador">Propia</span>
                          )}
                        </td>
                        <td>{formatearFactor8(obtenerFactorPrincipal(fila))}</td>
                        <td>
                          <strong>{formatearSumaFactores(fila)}</strong>
                        </td>
                        <td className="celda-acciones">{botonesAcciones(fila)}</td>
                      </tr>
                      {expandida === fila.id && (
                        <tr>
                          <td colSpan="12">{tablaDetalle(fila)}</td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="vista-tarjetas">
            {filas.map((fila) => {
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
                      <strong>Mercado:</strong> {etiquetaMercado(fila.mercado)}
                    </span>
                    <span>
                      <strong>Fecha pago:</strong> {fila.fechaPago}
                    </span>
                    <span>
                      <strong>ISFUT:</strong> {fila.isfut}
                    </span>
                    <span>
                      <strong>Estado:</strong> {oficial ? "🔒 Oficial" : "Propia"}
                    </span>
                    <span>
                      <strong>Factor col. 8:</strong>{" "}
                      {formatearFactor8(obtenerFactorPrincipal(fila))}
                    </span>
                    <span>
                      <strong>Suma factores:</strong> {formatearSumaFactores(fila)}
                    </span>
                  </div>

                  {expandida === fila.id && (
                    <div className="tabla-contenedor">{tablaDetalle(fila)}</div>
                  )}

                  <div className="tarjeta-acciones">{botonesAcciones(fila)}</div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
