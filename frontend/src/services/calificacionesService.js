export const CALIFICACIONES_MOCK = [
  {
    id: 1,
    corredora: "Corredora Pacífico SpA",
    ejercicio: 2025,
    mercado: "Acciones",
    instrumento: "COPEC",
    fechaPago: "12-05-2025",
    descripcion: "Dividendo definitivo",
    secuencia: "10450",
    isfut: "No",
    origen: "Bolsa",
    oficial: true,
    factor: 0.52277431,
    sumaFactores: 0.52277431,
    montosCol8a19: {
      col8: 120000,
      col9: 45000,
      col10: 0,
      col11: 0,
      col12: 0,
      col13: 0,
      col14: 0,
      col15: 0,
      col16: 0,
      col17: 0,
      col18: 0,
      col19: 0,
    },
  },
  {
    id: 2,
    corredora: "Corredora Pacífico SpA",
    ejercicio: 2025,
    mercado: "Acciones",
    instrumento: "SQM-B",
    fechaPago: "28-04-2025",
    descripcion: "Dividendo provisorio",
    secuencia: "10452",
    isfut: "Sí",
    origen: "Manual",
    oficial: false,
    factor: 0.381,
    sumaFactores: 0.381,
    montosCol8a19: {
      col8: 80000,
      col9: 20000,
      col10: 0,
      col11: 0,
      col12: 0,
      col13: 0,
      col14: 0,
      col15: 0,
      col16: 0,
      col17: 0,
      col18: 0,
      col19: 0,
    },
  },
  {
    id: 3,
    corredora: "Corredora Pacífico SpA",
    ejercicio: 2025,
    mercado: "CFI",
    instrumento: "CFI XYZ",
    fechaPago: "15-03-2025",
    descripcion: "Reparto de utilidades",
    secuencia: "10460",
    isfut: "No",
    origen: "Archivo",
    oficial: false,
    factor: 1.0,
    sumaFactores: 1.0,
    montosCol8a19: {
      col8: 50000,
      col9: 50000,
      col10: 0,
      col11: 0,
      col12: 0,
      col13: 0,
      col14: 0,
      col15: 0,
      col16: 0,
      col17: 0,
      col18: 0,
      col19: 0,
    },
  },
  {
    id: 4,
    corredora: "Inversiones Andina S.A.",
    ejercicio: 2025,
    mercado: "Acciones",
    instrumento: "FALABELLA",
    fechaPago: "04-06-2025",
    descripcion: "Distribución de utilidades",
    secuencia: "20910",
    isfut: "No",
    origen: "Bolsa",
    oficial: true,
    factor: 0.14562189,
    sumaFactores: 0.14562189,
    montosCol8a19: {
      col8: 30000,
      col9: 15000,
      col10: 0,
      col11: 0,
      col12: 0,
      col13: 0,
      col14: 0,
      col15: 0,
      col16: 0,
      col17: 0,
      col18: 0,
      col19: 0,
    },
  },
];

export async function obtenerCalificaciones({ token, corredoraActiva } = {}) {
  try {
    const headers = { Accept: "application/json" };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const respuesta = await fetch("/api/calificaciones", {
      method: "GET",
      headers,
      credentials: "include",
    });

    if (respuesta.status === 403) {
      const err = new Error("Acceso denegado");
      err.status = 403;
      throw err;
    }

    if (respuesta.status === 401) {
      const err = new Error("No autorizado");
      err.status = 401;
      throw err;
    }

    if (!respuesta.ok) {
      throw new Error(`Error HTTP ${respuesta.status}`);
    }

    const data = await respuesta.json();
    const lista = Array.isArray(data) ? data : data.items || data.resultados || [];
    return corredoraActiva
      ? lista.filter((item) => item.corredora === corredoraActiva)
      : lista;
  } catch (error) {
    if (error?.status === 403 || error?.status === 401) {
      throw error;
    }
    return corredoraActiva
      ? CALIFICACIONES_MOCK.filter((item) => item.corredora === corredoraActiva)
      : CALIFICACIONES_MOCK;
  }
}