export const MERCADOS = [
  { valor: "ACN", etiqueta: "Acciones" },
  { valor: "CFI", etiqueta: "Cuotas de fondos de inversión" },
  { valor: "FM", etiqueta: "Fondos mutuos" },
];

export function normalizarMercado(valor) {
  const texto = String(valor || "").trim().toUpperCase();
  if (texto === "CFI" || texto.startsWith("CUOTAS")) return "CFI";
  if (texto === "FM" || texto === "FONDOS MUTUOS") return "FM";
  return "ACN";
}

export function etiquetaMercado(valor) {
  return MERCADOS.find((m) => m.valor === valor)?.etiqueta || valor || "—";
}

export function formatearMonto(valor) {
  const num =
    typeof valor === "number"
      ? valor
      : Number(String(valor ?? "").trim().replace(",", "."));
  if (valor === null || valor === undefined || valor === "" || Number.isNaN(num)) {
    return "0";
  }
  return num.toLocaleString("es-CL", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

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

export function obtenerFactorPrincipal(fila) {
  const factores = fila?.factores;
  if (factores && typeof factores === "object") {
    if (factores.col8 !== undefined) return factores.col8;
    const clavesOrdenadas = Object.keys(factores).sort((a, b) => {
      const na = Number(a.replace(/\D+/g, "")) || 0;
      const nb = Number(b.replace(/\D+/g, "")) || 0;
      return na - nb;
    });
    if (clavesOrdenadas.length > 0) {
      return factores[clavesOrdenadas[0]];
    }
  }

  if (fila?.factor !== undefined) {
    return fila.factor;
  }

  return null;
}

export function calcularSumaFactores(fila) {
  if (
    fila?.sumaFactores !== null &&
    fila?.sumaFactores !== undefined &&
    fila?.sumaFactores !== ""
  ) {
    const desdeBackend =
      typeof fila.sumaFactores === "number"
        ? fila.sumaFactores
        : Number(String(fila.sumaFactores).trim().replace(",", "."));
    if (!Number.isNaN(desdeBackend)) {
      return desdeBackend;
    }
  }

  const factores = fila?.factores;
  if (factores && typeof factores === "object") {
    return Object.values(factores).reduce((acc, raw) => {
      if (raw === null || raw === undefined || raw === "") return acc;
      const num =
        typeof raw === "number"
          ? raw
          : Number(String(raw).trim().replace(",", "."));
      return Number.isNaN(num) ? acc : acc + num;
    }, 0);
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
  if (
    limpio.includes("bolsa") ||
    limpio.includes("oficial") ||
    limpio === "corredor"
  ) {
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
  const lower = rolNormalizado.toLowerCase();
  const esOperador = lower === "operador" || lower === "corredor";

  return {
    rol: rolNormalizado,
    puedeIngresar: esOperador,
    puedeCargaMasiva: esOperador,
    puedeEditar: esOperador,
    puedeEliminar: esOperador,
    puedeCrearAjuste: esOperador,
  };
}