import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function TextoConPuntos({ texto }) {
  return (
    <span className="texto-animado-puntos">
      <span>{texto}</span>
      <span className="puntos-bucle" aria-hidden="true">
        <span>.</span>
        <span>.</span>
        <span>.</span>
      </span>
    </span>
  );
}

function IconoUsuarioPredeterminado() {
  return (
    <span className="avatar-usuario" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
        <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v2h20v-2c0-3.33-6.67-5-10-5z" />
      </svg>
    </span>
  );
}

function obtenerTextoFooterRuta(pathname) {
  if (pathname.startsWith("/carga-masiva")) return "NUAM · Panel de Carga";
  if (pathname.startsWith("/auditoria")) return "NUAM · Panel de Auditoría";
  if (pathname.startsWith("/ingreso")) return "NUAM · Ingreso de Calificación";
  if (pathname.startsWith("/mantenedor")) return "NUAM · Panel de Calificaciones";
  return "NUAM · Calificaciones Tributarias";
}

export default function LayoutApp() {
  const {
    usuario,
    rol,
    corredoraActiva,
    permisos,
    cerrarSesion,
    cerrandoSesion,
    accesoDenegado403,
    setAccesoDenegado403,
  } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [saliendo, setSaliendo] = useState(false);
  const timeoutLogoutRef = useRef(null);

  const textoFooterRuta = obtenerTextoFooterRuta(pathname);

  useEffect(() => {
    return () => {
      if (timeoutLogoutRef.current) {
        clearTimeout(timeoutLogoutRef.current);
      }
      window.dispatchEvent(new Event("nuam:logout-fin"));
    };
  }, []);

  async function handleLogout() {
    if (saliendo || cerrandoSesion) return;
    setSaliendo(true);
    window.dispatchEvent(new Event("nuam:logout-inicio"));

    try {
      await cerrarSesion();
    } catch {
      // Continuar hacia login tras el delay aunque falle la petición
    }

    timeoutLogoutRef.current = setTimeout(() => {
      window.dispatchEvent(new Event("nuam:logout-fin"));
      navigate("/login", { replace: true });
    }, 4000);
  }

  const logoutActivo = saliendo || cerrandoSesion;

  return (
    <main className="pagina">
      <header className="encabezado">
        <div className="marca marca-nuam">NUAM</div>
        <div>
          <h1>Calificaciones Tributarias</h1>
          <p className="subtitulo">
            Administración de eventos de capital y factores tributarios
          </p>
        </div>

        <div className="controles-sesion">
          <div className="perfil-sesion">
            <div className="datos-usuario-rol">
              <strong className="nombre-usuario-sesion">{usuario || "—"}</strong>
              <span className="rol-usuario-sesion">{rol}</span>
            </div>
            <IconoUsuarioPredeterminado />
          </div>

          <button
            type="button"
            className="boton boton-secundario boton-logout"
            onClick={handleLogout}
            disabled={logoutActivo}
          >
            {logoutActivo ? (
              <TextoConPuntos texto="Cerrando sesión" />
            ) : (
              "Cerrar sesión"
            )}
          </button>
        </div>
      </header>

      <nav className="pestanas-modulos" aria-label="Secciones del mantenedor">
        <NavLink
          to="/mantenedor"
          className={({ isActive }) =>
            isActive ? "pestana activa" : "pestana"
          }
        >
          Calificaciones
        </NavLink>

        {permisos.puedeCargaMasiva && (
          <NavLink
            to="/carga-masiva"
            className={({ isActive }) =>
              isActive ? "pestana activa" : "pestana"
            }
          >
            Carga masiva
          </NavLink>
        )}

        <NavLink
          to="/auditoria"
          className={({ isActive }) =>
            isActive ? "pestana activa" : "pestana"
          }
        >
          Auditoría
        </NavLink>
      </nav>

      {accesoDenegado403 && (
        <div className="alerta-403" role="alert">
          <strong>Acceso denegado</strong>
          <button
            type="button"
            onClick={() => setAccesoDenegado403(false)}
            aria-label="Cerrar alerta de acceso denegado"
          >
            ×
          </button>
        </div>
      )}

      <div className="contenido-principal-ruta">
        <Outlet />
      </div>

      <footer className="pie">
        <span className="pie-izquierda">{textoFooterRuta}</span>
        <span className="pie-derecha">
          Rol actual: <strong>{rol}</strong> · Corredora:{" "}
          <strong>{corredoraActiva}</strong>
        </span>
      </footer>
    </main>
  );
}