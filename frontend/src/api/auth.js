import api from "./client";

export async function login(username, password) {
  const { data } = await api.post("/auth/login", {
    username,
    password,
  });
  return data; // { access, refresh }
}

export async function refreshToken(refresh) {
  const { data } = await api.post("/auth/refresh", { refresh });
  return data; // { access }
}

export async function obtenerUsuario() {
  const { data } = await api.get("/auth/me");
  return data; // { id, username, rol, corredora }
}