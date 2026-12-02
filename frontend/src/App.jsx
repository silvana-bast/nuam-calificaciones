import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import LayoutApp from "./components/LayoutApp";
import LoginPage from "./pages/LoginPage";
import MantenedorPage from "./pages/MantenedorPage";
import IngresoPage from "./pages/IngresoPage";
import CargaMasivaPage from "./pages/CargaMasivaPage";
import AuditoriaPage from "./pages/AuditoriaPage";
import "./App.css";

function obtenerTituloRuta(pathname) {
  if (pathname.startsWith("/login")) return "Inicio de Sesión | NUAM";
  if (pathname.startsWith("/carga-masiva")) return "Panel de Carga | NUAM";
  if (pathname.startsWith("/auditoria")) return "Panel de Auditoría | NUAM";
  if (pathname.startsWith("/mantenedor") || pathname.startsWith("/ingreso")) {
    return "Panel de Calificaciones | NUAM";
  }
  return "NUAM | Calificaciones Tributarias";
}

function RutaProtegida({
  children,
  requiereIngresar = false,
  requiereCargaMasiva = false,
  cerrandoEnCurso = false,
}) {
  const { estadoSesion, token, permisos } = useAuth();

  if (cerrandoEnCurso) {
    return children;
  }

  if (estadoSesion === "cargando") {
    return (
      <main className="pantalla-login">
        <p role="status">Verificando sesión...</p>
      </main>
    );
  }

  if (estadoSesion !== "autenticado" || !token) {
    return <Navigate to="/login" replace />;
  }

  if (
    (requiereIngresar && !permisos.puedeIngresar) ||
    (requiereCargaMasiva && !permisos.puedeCargaMasiva)
  ) {
    return (
      <section className="panel panel-denegado" role="alert">
        <h2>Acceso denegado</h2>
        <p>
          Tu rol actual (<strong>{permisos.rol}</strong>) no tiene permisos para acceder a esta sección.
        </p>
      </section>
    );
  }

  return children;
}

function RutaLogin() {
  const { estadoSesion, token } = useAuth();

  if (estadoSesion === "autenticado" && token) {
    return <Navigate to="/mantenedor" replace />;
  }

  return <LoginPage />;
}

function RutasApp() {
  const { pathname } = useLocation();
  const [cerrandoEnCurso, setCerrandoEnCurso] = useState(false);

  useEffect(() => {
    document.title = obtenerTituloRuta(pathname);
  }, [pathname]);

  useEffect(() => {
    function alIniciarLogout() {
      setCerrandoEnCurso(true);
    }
    function alTerminarLogout() {
      setCerrandoEnCurso(false);
    }

    window.addEventListener("nuam:logout-inicio", alIniciarLogout);
    window.addEventListener("nuam:logout-fin", alTerminarLogout);
    return () => {
      window.removeEventListener("nuam:logout-inicio", alIniciarLogout);
      window.removeEventListener("nuam:logout-fin", alTerminarLogout);
    };
  }, []);

  useEffect(() => {
    if (pathname.startsWith("/login")) {
      setCerrandoEnCurso(false);
    }
  }, [pathname]);

  return (
    <Routes>
      <Route path="/login" element={<RutaLogin />} />

      <Route
        path="/"
        element={
          <RutaProtegida cerrandoEnCurso={cerrandoEnCurso}>
            <LayoutApp />
          </RutaProtegida>
        }
      >
        <Route index element={<Navigate to="/mantenedor" replace />} />
        <Route path="mantenedor" element={<MantenedorPage />} />
        <Route
          path="ingreso"
          element={
            <RutaProtegida requiereIngresar cerrandoEnCurso={cerrandoEnCurso}>
              <IngresoPage key="nuevo" />
            </RutaProtegida>
          }
        />
        <Route
            path="ingreso/:id"
            element={
              <RutaProtegida requiereIngresar cerrandoEnCurso={cerrandoEnCurso}>
                <IngresoPage />
              </RutaProtegida>
            }
        />
        <Route
          path="carga-masiva"
          element={
            <RutaProtegida requiereCargaMasiva cerrandoEnCurso={cerrandoEnCurso}>
              <CargaMasivaPage />
            </RutaProtegida>
          }
        />
        <Route path="auditoria" element={<AuditoriaPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/mantenedor" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <RutasApp />
      </BrowserRouter>
    </AuthProvider>
  );
}