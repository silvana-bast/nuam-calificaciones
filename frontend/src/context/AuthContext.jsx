import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { login as loginApi, obtenerUsuario } from "../api/auth";
import { configurarHandlerSesionExpirada } from "../api/client";
import { obtenerPermisosPorRol } from "../utils/formatters";

const AuthContext = createContext(null);

function mapearRolBackend(rolBackend) {
  switch (String(rolBackend || "").toUpperCase()) {
    case "ADMINISTRADOR":
      return "Admin";
    case "CORREDOR":
      return "Operador";
    case "AUDITOR":
      return "Auditor";
    default:
      return "Operador";
  }
}

export function AuthProvider({ children }) {
  const [estadoSesion, setEstadoSesion] = useState("cargando"); // 'cargando' | 'autenticado' | 'anonimo'
  const [token, setToken] = useState("");
  const [usuario, setUsuario] = useState("");
  const [rolBackend, setRolBackend] = useState("");
  const [rol, setRol] = useState("Operador"); // 'Operador' | 'Auditor' | 'Admin'
  const [corredora, setCorredora] = useState(null);
  const [corredoraActiva, setCorredoraActiva] = useState("Sin corredora");
  const [errorSesion, setErrorSesion] = useState("");
  const [accesoDenegado403, setAccesoDenegado403] = useState(false);
  const [enviandoLogin, setEnviandoLogin] = useState(false);
  const [cerrandoSesion, setCerrandoSesion] = useState(false);

  const limpiarTokens = useCallback(() => {
    sessionStorage.removeItem("access");
    sessionStorage.removeItem("refresh");
    setToken("");
    setUsuario("");
    setRolBackend("");
    setRol("Operador");
    setCorredora(null);
    setCorredoraActiva("Sin corredora");
  }, []);

  const forzarCierrePorExpiracion = useCallback(() => {
    limpiarTokens();
    setAccesoDenegado403(false);
    setErrorSesion("Tu sesión expiró. Inicia sesión nuevamente.");
    setEstadoSesion("anonimo");
  }, [limpiarTokens]);

  useEffect(() => {
    configurarHandlerSesionExpirada(forzarCierrePorExpiracion);
  }, [forzarCierrePorExpiracion]);

  const cargarPerfilDesdeMe = useCallback(async (accessActual) => {
    const perfil = await obtenerUsuario();
    const rolRaw = perfil?.rol || "";
    const rolUi = mapearRolBackend(rolRaw);
    const datosCorredora = perfil?.corredora || null;
    const nombreCorredora = datosCorredora?.razonSocial || "Sin corredora";

    setToken(accessActual);
    setUsuario(perfil?.username || "");
    setRolBackend(rolRaw);
    setRol(rolUi);
    setCorredora(datosCorredora);
    setCorredoraActiva(nombreCorredora);
    setEstadoSesion("autenticado");
    setErrorSesion("");
    return perfil;
  }, []);

  useEffect(() => {
    let activo = true;

    async function verificarSesion() {
      const accessGuardado = sessionStorage.getItem("access");
      if (!accessGuardado) {
        if (activo) setEstadoSesion("anonimo");
        return;
      }

      try {
        await cargarPerfilDesdeMe(accessGuardado);
      } catch {
        if (!activo) return;
        limpiarTokens();
        setEstadoSesion("anonimo");
      }
    }

    verificarSesion();
    return () => {
      activo = false;
    };
  }, [cargarPerfilDesdeMe, limpiarTokens]);

  async function ingresarSesion({ username, password }) {
    setEnviandoLogin(true);
    setErrorSesion("");
    setAccesoDenegado403(false);

    try {
      const credenciales = await loginApi(username, password);
      const access = credenciales?.access;
      const refresh = credenciales?.refresh;

      if (!access) {
        setErrorSesion("No se recibió token de acceso del servidor.");
        return false;
      }

      sessionStorage.setItem("access", access);
      if (refresh) {
        sessionStorage.setItem("refresh", refresh);
      }

      await cargarPerfilDesdeMe(access);
      return { ok: true, token: access };
    } catch (error) {
      limpiarTokens();
      const status = error?.response?.status;
      const mensaje =
        error?.mensajeNormalizado ||
        error?.response?.data?.detail ||
        "Credenciales inválidas o error al iniciar sesión.";

      if (status === 403) {
        setAccesoDenegado403(true);
      }
      setErrorSesion(mensaje);
      setEstadoSesion("anonimo");
      return false;
    } finally {
      setEnviandoLogin(false);
    }
  }

  async function cerrarSesion() {
    setCerrandoSesion(true);
    try {
      limpiarTokens();
      setAccesoDenegado403(false);
      setErrorSesion("");
      setEstadoSesion("anonimo");
    } finally {
      setCerrandoSesion(false);
    }
  }

  const permisos = obtenerPermisosPorRol(rol);

  return (
    <AuthContext.Provider
      value={{
        estadoSesion,
        token,
        usuario,
        rol,
        rolBackend,
        corredora,
        corredoraActiva,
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