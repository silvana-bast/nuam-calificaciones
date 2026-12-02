import api from "./client";

export async function listarCalificaciones(params = {}) {
  const query = {};
  if (params.ejercicio) query.ejercicio = params.ejercicio;
  if (params.mercado) query.mercado = params.mercado;
  if (params.instrumento) query.instrumento = params.instrumento;
  if (params.corredora) query.corredora = params.corredora;

  const { data } = await api.get("/calificaciones", { params: query });
  return Array.isArray(data) ? data : [];
}

export async function obtenerCalificacion(id) {
  const { data } = await api.get(`/calificaciones/${id}`);
  return data;
}

export async function guardarCalificacion(payload) {
  const { data } = await api.post("/calificaciones", payload);
  return data;
}

export async function actualizarCalificacion(id, payload) {
  const { data } = await api.put(`/calificaciones/${id}`, payload);
  return data;
}

export async function eliminarCalificacion(id) {
  const { data } = await api.delete(`/calificaciones/${id}`);
  return data;
}

export async function cargarCsvCalificaciones(archivo, confirmar = false) {
  const formData = new FormData();
  formData.append("archivo", archivo);

  const { data } = await api.post("/calificaciones/carga", formData, {
    params: { confirmar: Boolean(confirmar) },
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return data;
}