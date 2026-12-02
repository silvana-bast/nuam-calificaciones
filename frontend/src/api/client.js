import axios from "axios";

const api = axios.create({
  baseURL: "/api/v1",
  headers: {
    "Content-Type": "application/json",
  },
});

let enRefresco = false;
let colaEspera = [];
let onSesionExpirada = null;

export function configurarHandlerSesionExpirada(fn) {
  onSesionExpirada = fn;
}

function resolverCola(error, nuevoAccess = null) {
  colaEspera.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(nuevoAccess);
    }
  });
  colaEspera = [];
}

api.interceptors.request.use((config) => {
  const esAuthRuta =
    config.url?.includes("/auth/login") || config.url?.includes("/auth/refresh");
  const access = sessionStorage.getItem("access");

  if (access && !esAuthRuta && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${access}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const esAuthRuta =
      original?.url?.includes("/auth/login") ||
      original?.url?.includes("/auth/refresh");

    if (status === 401 && original && !original._retry && !esAuthRuta) {
      const refresh = sessionStorage.getItem("refresh");

      if (!refresh) {
        sessionStorage.removeItem("access");
        sessionStorage.removeItem("refresh");
        if (onSesionExpirada) onSesionExpirada();
        return Promise.reject(error);
      }

      if (enRefresco) {
        return new Promise((resolve, reject) => {
          colaEspera.push({ resolve, reject });
        }).then((nuevoAccess) => {
          original.headers.Authorization = `Bearer ${nuevoAccess}`;
          return api(original);
        });
      }

      original._retry = true;
      enRefresco = true;

      try {
        const { data } = await axios.post("/api/v1/auth/refresh", { refresh });
        const nuevoAccess = data?.access;
        if (!nuevoAccess) {
          throw new Error("Sin access token en respuesta de refresh");
        }
        sessionStorage.setItem("access", nuevoAccess);
        resolverCola(null, nuevoAccess);
        original.headers.Authorization = `Bearer ${nuevoAccess}`;
        return api(original);
      } catch (refreshError) {
        resolverCola(refreshError, null);
        sessionStorage.removeItem("access");
        sessionStorage.removeItem("refresh");
        if (onSesionExpirada) onSesionExpirada();
        return Promise.reject(refreshError);
      } finally {
        enRefresco = false;
      }
    }

    const mensajeBackend =
      error.response?.data?.error ||
      error.response?.data?.detail ||
      error.message ||
      "Error de comunicación con el servidor.";

    error.mensajeNormalizado = mensajeBackend;
    return Promise.reject(error);
  }
);

export default api;