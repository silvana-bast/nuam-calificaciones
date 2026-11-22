import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { obtenerPermisosPorRol } from "../utils/formatters";

const AuthContext = createContext(null);

const STORAGE_KEY = "nuam_sesion_demo";

export function AuthProvider({ children }) {
  const [estadoSesion, setEstadoSesion] = useState("cargando"); // 'cargando' | 'autenticado' | 'anonimo' | 'error'
  const [token, setToken] = useState("");
  const [tokenCsrf, setTokenCsrf] = useState("");
  const [usuario, setUsuario] = useState("");
  const [rol, setRol] = useState("Operador"); // 'Operador' | 'Auditor' | 'Admin'
  const [corredoraActiva, setCorredoraActiva] = useState("Corredora Pacífico SpA");
  const [errorSesion, setErrorSesion] = useState("");
  const [accesoDenegado403, setAccesoDenegado403] = useState(false);
  const [enviandoLogin, setEnviandoLogin] = useState(false);
  const [cerrandoSesion, setCerrandoSesion] = useState(false);

  const guardarSesionLocal = useCallback((datos) => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(datos));
    } catch {
      // Ignorar fallos de almacenamiento en modo restringido
    }
  }, []);

  const limpiarSesionLocal = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignorar
    }
  }, []);

  useEffect(() => {
    let activo = true;

    async function verificarSesion() {
      try {
        const respuestaCsrf = await fetch("/api/auth/csrf/", {
          credentials: "include",
        });
        if (respuestaCsrf.ok) {
          const datosCsrf = await respuestaCsrf.json();
          if (activo && datosCsrf?.csrfToken) {
            setTokenCsrf(datosCsrf.csrfToken);
          }
        }

        const respuestaSesion = await fetch("/api/auth/session/", {
          credentials: "include",
        });
        if (respuestaSesion.ok) {
          const sesion = await respuestaSesion.json();
          if (!activo) return;
          if (sesion?.authenticated) {
            setUsuario(sesion.username || "usuario.demo");
            setRol(sesion.rol || "Operador");
            setCorredoraActiva(sesion.corredoraActiva || "Corredora Pacífico SpA");
            setToken(sesion.token || "sesion-activa");
            setEstadoSesion("autenticado");
            setErrorSesion("");
            return;
          }
        }
      } catch {
        // Si no hay backend levantado aún, revisamos sesión local o pasamos a login limpio
      }

      if (!activo) return;

      try {
        const guardada = sessionStorage.getItem(STORAGE_KEY);
        if (guardada) {
          const parsed = JSON.parse(guardada);
          if (parsed?.token && parsed?.usuario) {
            setToken(parsed.token);
            setUsuario(parsed.usuario);
            setRol(parsed.rol || "Operador");
            setCorredoraActiva(parsed.corredoraActiva || "Corredora Pacífico SpA");
            setEstadoSesion("autenticado");
            setErrorSesion("");
            return;
          }
        }
      } catch {
        // Ignorar JSON inválido
      }

      setEstadoSesion("anonimo");
    }

    verificarSesion();
    return () => {
      activo = false;
    };
  }, []);

  async function ingresarSesion({ username, password, rolSeleccionado, corredoraSeleccionada }) {
    setEnviandoLogin(true);
    setErrorSesion("");
    setAccesoDenegado403(false);

    try {
      const respuesta = await fetch("/api/auth/login/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(tokenCsrf ? { "X-CSRFToken": tokenCsrf } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ username, password }),
      });

      if (respuesta.status === 403) {
        setAccesoDenegado403(true);
        setErrorSesion("Acceso denegado");
        return;
      }

      if (respuesta.ok) {
        const resultado = await respuesta.json();
        const usuarioFinal = resultado.username || username;
        const rolFinal = resultado.rol || rolSeleccionado || "Operador";
        const corredoraFinal =
          resultado.corredoraActiva || corredoraSeleccionada || "Corredora Pacífico SpA";
        const tokenFinal = resultado.token || resultado.csrfToken || "token-sesion";

        setToken(tokenFinal);
        if (resultado.csrfToken) setTokenCsrf(resultado.csrfToken);
        setUsuario(usuarioFinal);
        setRol(rolFinal);
        setCorredoraActiva(corredoraFinal);
        setEstadoSesion("autenticado");
        guardarSesionLocal({
          token: tokenFinal,
          usuario: usuarioFinal,
          rol: rolFinal,
          corredoraActiva: corredoraFinal,
        });
        return;
      }

      const resultadoError = await respuesta.json().catch(() => ({}));
      setErrorSesion(resultadoError.error || "No se pudo iniciar sesión.");
    } catch {
      // Fallback ágil en modo desarrollo/demo cuando la API aún no responde
      const usuarioDemo = username.trim() || "operador.nuam";
      const rolDemo = rolSeleccionado || "Operador";
      const corredoraDemo = corredoraSeleccionada || "Corredora Pacífico SpA";
      const tokenDemo = `demo-token-${Date.now()}`;

      setToken(tokenDemo);
      setUsuario(usuarioDemo);
      setRol(rolDemo);
      setCorredoraActiva(corredoraDemo);
      setEstadoSesion("autenticado");
      guardarSesionLocal({
        token: tokenDemo,
        usuario: usuarioDemo,
        rol: rolDemo,
        corredoraActiva: corredoraDemo,
      });
    } finally {
      setEnviandoLogin(false);
    }
  }

  async function cerrarSesion() {
    setCerrandoSesion(true);
    try {
      await fetch("/api/auth/logout/", {
        method: "POST",
        headers: tokenCsrf ? { "X-CSRFToken": tokenCsrf } : {},
        credentials: "include",
      });
    } catch {
      // Ignorar error de red en logout demo
    } finally {
      limpiarSesionLocal();
      setToken("");
      setUsuario("");
      setAccesoDenegado403(false);
      setEstadoSesion("anonimo");
      setCerrandoSesion(false);
    }
  }

  const permisos = obtenerPermisosPorRol(rol);

  return (
    <AuthContext.Provider
      value={{
        estadoSesion,
        token,
        tokenCsrf,
        usuario,
        rol,
        corredoraActiva,
        setCorredoraActiva,
        setRol,
        permisos,
        errorSesion,
        accesoDenegado403,
        setAccesoDenegado403,
        enviandoLogin,
        cerrandoSesion,
        ingresarSesion,
        cerrarSesion,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth debe usarse dentro de AuthProvider");
  }
  return ctx;
}