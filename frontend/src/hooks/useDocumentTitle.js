import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const TITULOS_POR_RUTA = [
  { prefix: "/login", title: "Inicio de Sesión | NUAM" },
  { prefix: "/mantenedor", title: "Panel de Calificaciones | NUAM" },
  { prefix: "/ingreso", title: "Ingreso de Calificación | NUAM" },
  { prefix: "/carga-masiva", title: "Panel de Carga | NUAM" },
  { prefix: "/auditoria", title: "Panel de Auditoría | NUAM" },
];

export function usePageTitle(tituloOverride) {
  const { pathname } = useLocation();

  useEffect(() => {
    if (tituloOverride) {
      document.title = tituloOverride;
      return;
    }

    const coincidencia = TITULOS_POR_RUTA.find((item) =>
      pathname.startsWith(item.prefix)
    );
    document.title = coincidencia ? coincidencia.title : "NUAM | Calificaciones Tributarias";
  }, [pathname, tituloOverride]);
}