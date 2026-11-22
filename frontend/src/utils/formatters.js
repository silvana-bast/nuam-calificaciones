export function formatearFactor8(valor) {
  if (valor === null || valor === undefined || valor === "") {
    return "0,00000000";
  }

  const normalizado =
    typeof valor === "number"
      ? valor
      : Number(String(valor).trim().replace(/\s+/g, "").replace(",", "."));

  if (Number.isNaN(normalizado)) {
    return "0,00000000";
  }

  return normalizado.toFixed(8).replace(".", ",");
}

export function calcularSumaFactores(fila) {
  if (typeof fila?.sumaFactores === "number" && !Number.isNaN(fila.sumaFactores)) {
    return fila.sumaFactores;
  }

  const posiblesClaves = [
    "f8", "f9", "f10", "f11", "f12", "f13", "f14", "f15", "f16", "f17",
    "f18", "f19", "f20", "f21", "f22", "f23", "f24", "f25", "f26", "f27",
    "f28", "f29", "f30", "f31", "f32", "f33", "f34", "f35", "f36", "f37",
  ];

  return posiblesClaves.reduce((acc, clave) => {
    const raw = fila?.[clave];
    if (raw === null || raw === undefined || raw === "") return acc;
    const num =
      typeof raw === "number"
        ? raw
        : Number(String(raw).trim().replace(",", "."));
    return Number.isNaN(num) ? acc : acc + num;
  }, 0);
}

export function formatearSumaFactores(fila) {
  return formatearFactor8(calcularSumaFactores(fila));
}

export function normalizarOrigen(origen) {
  const limpio = String(origen || "").trim().toLowerCase();
  if (limpio === "bolsa" || limpio === "corredor") {
    return { etiqueta: "Bolsa", variante: "bolsa" };
  }
  if (limpio === "manual" || limpio === "sistema") {
    return { etiqueta: "Manual", variante: "manual" };
  }
  return { etiqueta: "Archivo", variante: "archivo" };
}

export function esCalificacionOficial(fila) {
  return Boolean(fila?.oficial);
}

export function obtenerPermisosPorRol(rol) {
  const rolNormalizado = String(rol || "Operador").trim();
  const esAuditor = rolNormalizado.toLowerCase() === "auditor";
  const esAdmin = rolNormalizado.toLowerCase() === "admin";

  return {
    rol: rolNormalizado,
    puedeIngresar: !esAuditor,
    puedeCargaMasiva: !esAuditor,
    puedeEditar: !esAdmin,
    puedeEliminar: !esAdmin,
    puedeCrearAjuste: !esAuditor,
  };
}