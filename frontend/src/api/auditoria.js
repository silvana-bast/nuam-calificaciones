import api from "./client";

export async function listarAuditoria(accion = "") {
  const params = {};
  if (accion) params.accion = accion;

  const { data } = await api.get("/auditoria", { params });
  return Array.isArray(data) ? data : [];
}