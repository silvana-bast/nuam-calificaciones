import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import fondoLogin from "../assets/background.jpg";

function TextoConPuntos({ texto }) {
  return (
    <span className="texto-animado-puntos">
      <span>{texto}</span>
      <span className="puntos-bucle" aria-hidden="true">
        <span>.</span>
        <span>.</span>
        <span>.</span>
      </span>
    </span>
  );
}

export default function LoginPage() {
  const {
    ingresarSesion,
    errorSesion,
    enviandoLogin,
    estadoSesion,
    token,
  } = useAuth();
  const navigate = useNavigate();

  const [usuario, setUsuario] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [redirigiendo, setRedirigiendo] = useState(false);
  const [errorLocal, setErrorLocal] = useState("");
  const timeoutRef = useRef(null);

  const mostrarContrasena = usuario.trim().length > 0;
  const mensajeError = errorLocal || errorSesion;

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  function manejarUsuario(evento) {
    const valor = evento.target.value;
    setUsuario(valor);
    setErrorLocal("");
    if (!valor.trim()) {
      setContrasena("");
    }
  }

  function manejarContrasena(evento) {
    setContrasena(evento.target.value);
    setErrorLocal("");
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (!usuario.trim() || !contrasena || enviandoLogin || redirigiendo) {
      return;
    }

    setErrorLocal("");
    setRedirigiendo(false);

    try {
      const resultado = await ingresarSesion({
        username: usuario.trim(),
        password: contrasena,
      });

      if (resultado === false) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 0));

      const autenticado =
        resultado?.ok === true ||
        resultado?.authenticated === true ||
        Boolean(resultado?.token) ||
        Boolean(resultado?.username) ||
        (estadoSesion === "autenticado" && Boolean(token));

      if (!autenticado && resultado !== undefined) {
        return;
      }

      if (document.querySelector(".error-login")) {
        return;
      }

      setRedirigiendo(true);
      timeoutRef.current = setTimeout(() => {
        navigate("/mantenedor", { replace: true });
      }, 4000);
    } catch {
      setErrorLocal("No se pudo iniciar sesión. Intenta nuevamente.");
      setRedirigiendo(false);
    }
  }

  const mostrarExito = redirigiendo && !mensajeError;
  const bloqueado = enviandoLogin || mostrarExito;

  return (
    <main
      className="pantalla-login"
      style={{ "--login-bg": `url(${fondoLogin})` }}
    >
      <section className="tarjeta-login" aria-labelledby="titulo-login">
        <div className="marca marca-nuam marca-login">NUAM</div>
        <p className="sobre-titulo">Te damos la bienvenida</p>
        <h1 id="titulo-login">Inicio de Sesión</h1>

        <form className="formulario-login" onSubmit={enviar}>
          <label>
            Usuario
            <input
              type="text"
              name="username"
              autoComplete="username"
              placeholder="Ingrese su usuario..."
              value={usuario}
              onChange={manejarUsuario}
              disabled={bloqueado}
              required
              autoFocus
            />
          </label>

          <div
            className={`campo-contrasena-revelable ${
              mostrarContrasena ? "visible" : "oculto"
            }`}
            aria-hidden={!mostrarContrasena}
          >
            <label>
              Contraseña
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                placeholder="Ingrese su contraseña..."
                value={contrasena}
                onChange={manejarContrasena}
                disabled={bloqueado || !mostrarContrasena}
                required={mostrarContrasena}
              />
            </label>
          </div>

          {mensajeError && (
            <p className="error-login" role="alert">
              {mensajeError}
            </p>
          )}

          {mostrarExito && (
            <p className="estado-redireccion" role="status">
              <TextoConPuntos texto="Acceso concedido. Ingresando al panel" />
            </p>
          )}

          <button
            type="submit"
            className="boton boton-principal boton-login"
            disabled={bloqueado || !mostrarContrasena || !contrasena}
          >
            {mostrarExito ? (
              <TextoConPuntos texto="Ingresando" />
            ) : enviandoLogin ? (
              <TextoConPuntos texto="Validando" />
            ) : (
              "Ingresar"
            )}
          </button>
        </form>

        <footer className="creditos-login">
          <p className="creditos-login-texto">Hecho con ❤️</p>
          <p className="creditos-login-oculto">(y con lágrimas...)</p>
          <p className="creditos-login-autores">
            Silvana Bastida y Benjamín Caba
          </p>
        </footer>
      </section>
    </main>
  );
}