
import { useEffect, useState } from "react";
import "./App.css";

const datosIniciales = [
  {
    id: 1,
    ejercicio: 2025,
    mercado: "Acciones",
    instrumento: "COPEC",
    fechaPago: "12-05-2025",
    descripcion: "Dividendo definitivo",
    secuencia: "10450",
    isfut: "No",
    origen: "Corredor",
    factor: "0",
    f8: "0,5228",
    f9: "0,1740",
    f37: "0",
  },
  {
    id: 2,
    ejercicio: 2025,
    mercado: "Acciones",
    instrumento: "SQM-B",
    fechaPago: "28-04-2025",
    descripcion: "Dividendo provisorio",
    secuencia: "10452",
    isfut: "Sí",
    origen: "Sistema",
    factor: "0",
    f8: "0,3810",
    f9: "0,0000",
    f37: "0",
  },
  {
    id: 3,
    ejercicio: 2025,
    mercado: "CFI",
    instrumento: "CFI XYZ",
    fechaPago: "15-03-2025",
    descripcion: "Reparto de utilidades",
    secuencia: "10460",
    isfut: "No",
    origen: "Archivo",
    factor: "0",
    f8: "0,7000",
    f9: "0,3000",
    f37: "0",
  },
];

function FormularioLogin({ alIngresar, error, cargando }) {
  const [usuario, setUsuario] = useState("");
  const [contrasena, setContrasena] = useState("");

  function enviar(evento) {
    evento.preventDefault();
    alIngresar({ username: usuario, password: contrasena });
  }

  return (
    <main className="pantalla-login">
      <section className="tarjeta-login" aria-labelledby="titulo-login">
        <div className="marca marca-login">NUAM</div>
        <p className="sobre-titulo">GESTIÓN TRIBUTARIA</p>
        <h1 id="titulo-login">Iniciar sesión</h1>
        <p className="subtitulo-login">
          Ingresa con tu usuario para acceder a las calificaciones tributarias.
        </p>

        <form className="formulario-login" onSubmit={enviar}>
          <label>
            Usuario
            <input
              type="text"
              name="username"
              autoComplete="username"
              value={usuario}
              onChange={(evento) => setUsuario(evento.target.value)}
              required
              autoFocus
            />
          </label>

          <label>
            Contraseña
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              value={contrasena}
              onChange={(evento) => setContrasena(evento.target.value)}
              required
            />
          </label>

          {error && (
            <p className="error-login" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="boton boton-principal boton-login"
            disabled={cargando}
          >
            {cargando ? "Ingresando..." : "Ingresar"}
          </button>
        </form>
      </section>
    </main>
  );
}

function App() {
  const [estadoSesion, setEstadoSesion] = useState("cargando");
  const [tokenCsrf, setTokenCsrf] = useState("");
  const [usuario, setUsuario] = useState("");
  const [errorSesion, setErrorSesion] = useState("");
  const [enviandoLogin, setEnviandoLogin] = useState(false);
  const [cerrandoSesion, setCerrandoSesion] = useState(false);
  const [datos, setDatos] = useState(datosIniciales);
  const [mercado, setMercado] = useState("Acciones");
  const [origen, setOrigen] = useState("Todos");
  const [periodo, setPeriodo] = useState("2025");
  const [busqueda, setBusqueda] = useState("");
  const [seleccionado, setSeleccionado] = useState(null);
  const [mensaje, setMensaje] = useState("");
const [formularioAbierto, setFormularioAbierto] = useState(false);

  useEffect(() => {
    let activo = true;

    async function verificarSesion() {
      try {
        const respuestaCsrf = await fetch("/api/auth/csrf/");
        const datosCsrf = await respuestaCsrf.json();
        if (!respuestaCsrf.ok) {
          throw new Error("No se pudo inicializar la autenticación.");
        }

        if (activo) setTokenCsrf(datosCsrf.csrfToken);

        const respuestaSesion = await fetch("/api/auth/session/");
        const sesion = await respuestaSesion.json();
        if (!respuestaSesion.ok) {
          throw new Error("No se pudo verificar la sesión.");
        }

        if (!activo) return;
        setUsuario(sesion.username || "");
        setEstadoSesion(sesion.authenticated ? "autenticado" : "anonimo");
        setErrorSesion("");
      } catch {
        if (!activo) return;
        setErrorSesion(
          "No se pudo conectar con el servidor. Comprueba que el backend esté iniciado e inténtalo de nuevo."
        );
        setEstadoSesion("error");
      }
    }

    verificarSesion();
    return () => {
      activo = false;
    };
  }, []);

  async function ingresarSesion(credenciales) {
    setEnviandoLogin(true);
    setErrorSesion("");

    try {
      const respuesta = await fetch("/api/auth/login/", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": tokenCsrf,
        },
        body: JSON.stringify(credenciales),
      });
      const resultado = await respuesta.json();

      if (!respuesta.ok) {
        setErrorSesion(resultado.error || "No se pudo iniciar sesión.");
        return;
      }

      setTokenCsrf(resultado.csrfToken);
      setUsuario(resultado.username);
      setEstadoSesion("autenticado");
    } catch {
      setErrorSesion("No se pudo conectar con el servidor. Inténtalo nuevamente.");
    } finally {
      setEnviandoLogin(false);
    }
  }

  async function cerrarSesion() {
    setCerrandoSesion(true);
    setMensaje("");

    try {
      const respuesta = await fetch("/api/auth/logout/", {
        method: "POST",
        headers: { "X-CSRFToken": tokenCsrf },
      });
      const resultado = await respuesta.json();

      if (!respuesta.ok) {
        setMensaje("No se pudo cerrar la sesión. Inténtalo nuevamente.");
        return;
      }

      setTokenCsrf(resultado.csrfToken);
      setUsuario("");
      setEstadoSesion("anonimo");
    } catch {
      setMensaje("No se pudo conectar con el servidor para cerrar la sesión.");
    } finally {
      setCerrandoSesion(false);
    }
  }

  if (estadoSesion === "cargando") {
    return (
      <main className="pantalla-login">
        <p role="status">Verificando sesión...</p>
      </main>
    );
  }

  if (estadoSesion === "error") {
    return (
      <main className="pantalla-login">
        <section className="tarjeta-login" role="alert">
          <div className="marca marca-login">NUAM</div>
          <h1>No se pudo conectar</h1>
          <p className="subtitulo-login">{errorSesion}</p>
          <button
            className="boton boton-principal boton-login"
            onClick={() => window.location.reload()}
          >
            Reintentar
          </button>
        </section>
      </main>
    );
  }

  if (estadoSesion === "anonimo") {
    return (
      <FormularioLogin
        alIngresar={ingresarSesion}
        error={errorSesion}
        cargando={enviandoLogin}
      />
    );
  }

  const resultados = datos.filter((fila) => {
    const coincideMercado = fila.mercado === mercado;
    const coincidePeriodo =
      periodo === "Todos" || String(fila.ejercicio) === periodo;
    const coincideOrigen = origen === "Todos" || fila.origen === origen;
    const coincideBusqueda =
      fila.instrumento.toLowerCase().includes(busqueda.toLowerCase()) ||
      fila.descripcion.toLowerCase().includes(busqueda.toLowerCase());

    return (
      coincideMercado &&
      coincidePeriodo &&
      coincideOrigen &&
      coincideBusqueda
    );
  });

  function limpiar() {
    setMercado("Acciones");
    setOrigen("Todos");
    setPeriodo("2025");
    setBusqueda("");
    setSeleccionado(null);
    setMensaje("");
  }

function ingresar() {
  setFormularioAbierto(true);
  setMensaje("");
}

  function modificar() {
    if (!seleccionado) {
      setMensaje("Selecciona primero un registro de la grilla.");
      return;
    }

    const fila = datos.find((dato) => dato.id === seleccionado);

    if (fila.origen === "Sistema") {
      setMensaje("Este registro está protegido y no se puede modificar aquí.");
      return;
    }

    setMensaje(
      `Registro ${fila.instrumento} seleccionado para modificación. El formulario se implementará después.`
    );
  }

  function eliminar() {
    if (!seleccionado) {
      setMensaje("Selecciona primero un registro de la grilla.");
      return;
    }

    const fila = datos.find((dato) => dato.id === seleccionado);

    if (fila.origen === "Sistema") {
      setMensaje("Este registro está protegido y no se puede eliminar aquí.");
      return;
    }

    const confirmar = window.confirm(
      `¿Deseas eliminar el registro ${fila.instrumento}?`
    );

    if (!confirmar) return;

    setDatos((anteriores) =>
      anteriores.filter((dato) => dato.id !== seleccionado)
    );
    setSeleccionado(null);
    setMensaje("Registro eliminado de la demostración local.");
  }

  function cargaMasiva(evento) {
    const archivo = evento.target.files?.[0];

    if (!archivo) return;

    setMensaje(
      `Archivo seleccionado: ${archivo.name}. La importación se implementará después.`
    );
    evento.target.value = "";
  }

  return (
    <>
      {formularioAbierto && (
        <div className="modal-fondo">
          <section className="modal-formulario">
            <h2>Nueva calificación tributaria</h2>
            <p>Ingresa los datos del evento de capital.</p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setMensaje(
                  "Formulario validado. El guardado en PostgreSQL se implementará después."
                );
                setFormularioAbierto(false);
              }}
            >
              <div className="campos-formulario">
                <label>
                  Ejercicio
                  <input type="number" name="ejercicio" required />
                </label>

                <label>
                  Mercado
                  <select name="mercado" required>
                    <option value="Acciones">Acciones</option>
                    <option value="CFI">CFI</option>
                    <option value="Fondos mutuos">Fondos mutuos</option>
                  </select>
                </label>

                <label>
                  Instrumento
                  <input name="instrumento" placeholder="Ej.: COPEC" required />
                </label>

                <label>
                  Fecha de pago
                  <input type="date" name="fechaPago" required />
                </label>

                <label className="campo-completo">
                  Descripción
                  <input name="descripcion" required />
                </label>

                <label>
                  Secuencia del evento
                  <input type="number" name="secuencia" required />
                </label>

                <label>
                  ISFUT
                  <select name="isfut">
                    <option value="No">No</option>
                    <option value="Sí">Sí</option>
                  </select>
                </label>
              </div>

              <div className="botones-formulario">
                <button
                  type="button"
                  className="boton boton-secundario"
                  onClick={() => setFormularioAbierto(false)}
                >
                  Cancelar
                </button>

                <button type="submit" className="boton boton-principal">
                  Validar formulario
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    <main className="pagina">
      <header className="encabezado">
        <div className="marca">NUAM</div>
        <div>
          <p className="sobre-titulo">GESTIÓN TRIBUTARIA</p>
          <h1>Calificaciones Tributarias</h1>
          <p className="subtitulo">
            Administración de eventos de capital y factores tributarios
          </p>
        </div>
        <div className="controles-sesion">
          <span>Usuario: {usuario}</span>
          <button
            className="boton boton-secundario"
            onClick={cerrarSesion}
            disabled={cerrandoSesion}
          >
            {cerrandoSesion ? "Cerrando..." : "Cerrar sesión"}
          </button>
        </div>
      </header>

      <section className="panel">
        <div className="barra-panel">
          <div>
            <span className="indicador" />
            <strong>Mantenedor de Calificaciones Tributarias</strong>
          </div>
          <span className="etiqueta">ENTORNO DE DEMOSTRACIÓN</span>
        </div>

        <div className="filtros">
          <label>
            Mercado
            <select
              value={mercado}
              onChange={(e) => setMercado(e.target.value)}
            >
              <option>Acciones</option>
              <option>CFI</option>
              <option>Fondos mutuos</option>
            </select>
          </label>

          <label>
            Origen
            <select
              value={origen}
              onChange={(e) => setOrigen(e.target.value)}
            >
              <option value="Todos">Todos los orígenes</option>
              <option value="Corredor">Corredor</option>
              <option value="Sistema">Sistema</option>
              <option value="Archivo">Archivo</option>
            </select>
          </label>

          <label>
            Período
            <select
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value)}
            >
              <option value="2025">2025</option>
              <option value="2024">2024</option>
              <option value="Todos">Todos los períodos</option>
            </select>
          </label>

          <label className="campo-busqueda">
            Buscar instrumento o descripción
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Ej.: COPEC"
            />
          </label>

          <div className="acciones-filtro">
            <button
              className="boton boton-principal"
              onClick={() => setMensaje(`${resultados.length} registro(s) encontrado(s).`)}
            >
              Buscar
            </button>
            <button className="boton boton-secundario" onClick={limpiar}>
              Limpiar
            </button>
          </div>
        </div>

        <div className="resumen">
          <span>Resultados</span>
          <strong>{resultados.length} registros</strong>
        </div>

        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Ejercicio</th>
                <th>Instrumento</th>
                <th>Fecha pago</th>
                <th>Descripción</th>
                <th>Sec. evento</th>
                <th>ISFUT</th>
                <th>Origen</th>
                <th>F. act.</th>
                <th>F8</th>
                <th>F9</th>
                <th>F37</th>
              </tr>
            </thead>
            <tbody>
              {resultados.map((fila) => (
                <tr
                  key={fila.id}
                  className={seleccionado === fila.id ? "fila-seleccionada" : ""}
                  onClick={() => {
                    setSeleccionado(fila.id);
                    setMensaje("");
                  }}
                >
                  <td>{fila.ejercicio}</td>
                  <td><strong>{fila.instrumento}</strong></td>
                  <td>{fila.fechaPago}</td>
                  <td>{fila.descripcion}</td>
                  <td>{fila.secuencia}</td>
                  <td>{fila.isfut}</td>
                  <td>
                    <span className={`origen origen-${fila.origen.toLowerCase()}`}>
                      {fila.origen}
                    </span>
                  </td>
                  <td>{fila.factor}</td>
                  <td>{fila.f8}</td>
                  <td>{fila.f9}</td>
                  <td>{fila.f37}</td>
                </tr>
              ))}
              {resultados.length === 0 && (
                <tr>
                  <td colSpan="11" className="sin-resultados">
                    No hay registros que coincidan con los filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="acciones">
          <button className="boton boton-principal" onClick={ingresar}>
            <span>＋</span> Ingresar
          </button>
          <button className="boton boton-secundario" onClick={modificar}>
            Modificar
          </button>
          <button className="boton boton-peligro" onClick={eliminar}>
            Eliminar
          </button>
          <label className="boton boton-secundario boton-archivo">
            ↑ Carga masiva
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={cargaMasiva}
              hidden
            />
          </label>
        </div>

        {mensaje && (
          <div className="mensaje" role="status">
            {mensaje}
            <button onClick={() => setMensaje("")} aria-label="Cerrar mensaje">
              ×
            </button>
          </div>
        )}
      </section>

      <footer className="pie">
        <span>NUAM · Calificaciones Tributarias</span>
        <span>Los datos visibles son ficticios y solo sirven para demostración.</span>
      </footer>
    </main>
    </>
  );
}

export default App;
