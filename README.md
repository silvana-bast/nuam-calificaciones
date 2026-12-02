# NUAM · Mantenedor de calificaciones tributarias

Proyecto Integrado TIHV43. Sistema para que las corredoras ingresen, carguen de forma masiva y consulten las calificaciones tributarias de los eventos de capital. También incluye la auditoría de todas las operaciones.

| Capa | Tecnología |
|---|---|
| Backend | Python 3.12+ · Django 6.1 · Django REST Framework · SimpleJWT · Argon2 |
| Base de datos | PostgreSQL 17 |
| Frontend | React + Vite (carpeta `frontend/`) |

```
nuam-calificaciones/
├── backend/
│   ├── config/                 # settings, urls
│   ├── calificaciones/         # app: modelos, vistas, cálculo, carga masiva, pruebas
│   │   └── fixtures/           # CSV de prueba para la carga masiva
│   ├── requirements.txt
│   ├── pytest.ini
│   └── .env.example
└── frontend/
```

---

## Instalación del backend en Windows

Requisitos: Python 3.12 o superior, PostgreSQL 17 (con `psql` y `createdb` en el PATH) y Git. Todos los comandos son para **PowerShell**.

### 1. Clonar y entrar a `backend`

```powershell
git clone https://github.com/silvana-bast/nuam-calificaciones.git
cd nuam-calificaciones\backend
```

### 2. Crear y activar el entorno virtual

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
```

> Si PowerShell bloquea el script, ejecuta una sola vez:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

### 3. Instalar dependencias

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 4. Configurar variables de entorno

```powershell
Copy-Item .env.example .env
notepad .env
```

Completa `DJANGO_SECRET_KEY`, `DB_USER`, `DB_PASSWORD` y `CLAVE_USUARIOS_PRUEBA`. El archivo `.env` está en `.gitignore` y **nunca** se sube al repositorio.

### 5. Crear la base de datos

```powershell
createdb -U postgres nuam-calificaciones
```

> Para que `pytest` funcione, el usuario de `DB_USER` necesita permiso para crear bases de datos, porque pytest crea una base temporal `test_nuam-calificaciones`. Con el usuario `postgres` ya lo tiene. Con otro usuario:
> `psql -U postgres -c "ALTER USER mi_usuario CREATEDB;"`

### 6. Migrar y cargar datos de prueba

```powershell
python manage.py migrate
python manage.py cargar_datos_prueba
```

`cargar_datos_prueba` es idempotente: se puede ejecutar varias veces sin duplicar nada. Crea los roles, dos corredoras ficticias, los usuarios de prueba, el evento COPEC 2026 (secuencia 10452) con su calificación oficial y los instrumentos que usan los CSV de carga masiva.

### 7. Levantar el servidor

```powershell
python manage.py runserver
```

La API queda en `http://127.0.0.1:8000/api/v1/`.

### 8. Ejecutar las pruebas

```powershell
python -m pytest -v
```

### Frontend (opcional)

```powershell
cd ..\frontend
npm install
npm run dev
```

Vite (`http://localhost:5173`) redirige `/api` a `http://127.0.0.1:8000`.

---

## Usuarios de prueba

Todos usan la contraseña definida en `CLAVE_USUARIOS_PRUEBA` del `.env`.

| Usuario | Rol | Corredora | Puede |
|---|---|---|---|
| `corredor_a` | CORREDOR | Corredora A | Ver lo suyo y las oficiales; crear, modificar, eliminar y cargar CSV |
| `corredor_b` | CORREDOR | Corredora B | Ídem, solo sobre la Corredora B |
| `admin_nuam` | ADMINISTRADOR | — | Ver todo y la auditoría completa; también entra al admin de Django |
| `auditor_nuam` | AUDITOR | — | Ver todo y la auditoría completa (solo lectura) |

---

## Endpoints (`/api/v1/`)

Todos, excepto `auth/login` y `auth/refresh`, requieren el encabezado `Authorization: Bearer <access>`.

| Método | Ruta | Quién | Descripción |
|---|---|---|---|
| POST | `auth/login` | Todos | `{"username","password"}` → `{"access","refresh"}` |
| POST | `auth/refresh` | Todos | `{"refresh"}` → `{"access"}` |
| GET | `auth/me` | Autenticado | Usuario, rol y corredora del token |
| GET | `calificaciones` | Autenticado | Listado. Filtros: `?ejercicio=&mercado=&instrumento=&corredora=`. Un corredor solo ve lo suyo y las oficiales; si pide otra corredora → **403** |
| POST | `calificaciones` | CORREDOR | `{"evento": id, "montos": {"8": "52277.4310", …}}` o `{"evento": id, "factores": {…}}` → **201** si la crea, **200** si la actualiza |
| GET | `calificaciones/<id>` | Autenticado | Detalle. Si es de otra corredora → **403** |
| PUT | `calificaciones/<id>` | CORREDOR | Modifica una propia (mismo body sin `evento`). Oficial o ajena → **403** |
| DELETE | `calificaciones/<id>` | CORREDOR | Elimina una propia → **204**. Oficial o ajena → **403** |
| POST | `calificaciones/carga?confirmar=false\|true` | CORREDOR | Carga masiva CSV (multipart, campo `archivo`); ver más abajo |
| GET | `auditoria?accion=` | Todos los roles | Registros, del más reciente al más antiguo. ADMINISTRADOR y AUDITOR ven todo; un CORREDOR ve solo lo de su corredora |

Errores: `400 {"error": "mensaje"}` · `401` sin token o token vencido · `403 {"error": …}` (además se registra `ACCESO_DENEGADO` en la auditoría) · `404`.

### Reglas de cálculo

- `factor = monto_columna / suma(montos c8–c19)`, redondeado `ROUND_HALF_UP` a 8 decimales. Todo el cálculo usa `Decimal`, nunca `float`.
- Mensajes de validación:
  - `La secuencia debe ser mayor a 10.000`
  - `No hay montos para calcular`
  - `La suma de factores no puede superar 1`: solo se aplica cuando se ingresan factores directamente. Con montos, la suma es 1 por construcción, salvo un posible ±0,00000001 por el redondeo de cada columna.
- Cada factor debe estar entre 0 y 1. Los montos se guardan con 4 decimales y los factores con 8.

---

## Carga masiva CSV

`POST /api/v1/calificaciones/carga` (multipart, campo `archivo`):

- `?confirmar=false` (por defecto) → **previsualiza** sin grabar.
- `?confirmar=true` → graba **solo las filas válidas** dentro de una transacción. Crea o reutiliza el evento, y crea o actualiza la calificación de la corredora del token con `origen = ARCHIVO`, sin duplicar. Cada fila grabada y el resumen de la carga quedan en la auditoría como `CARGA_MASIVA`.
- Archivo vacío, sin filas, que no esté en UTF-8 o con encabezado incorrecto → **400**.

Respuesta:

```json
{
  "total": 33, "validas": 20, "con_error": 13, "confirmado": false,
  "filas": [
    {"fila": 2, "instrumento": "EMPRESA-HDU", "secuencia": "10001", "estado": "VALIDA",
     "errores": [], "factores": {"col8": "0.52277431", "col9": "0.17400052", "...": "..."}},
    {"fila": 23, "instrumento": "MINERA-NORTE", "secuencia": "9999", "estado": "ERROR",
     "errores": [{"campo": "secuencia", "mensaje": "La secuencia debe ser mayor a 10.000"}],
     "factores": null}
  ]
}
```

Con `confirmar=true` la respuesta agrega `grabadas`, `creadas` y `actualizadas`. `fila` es el número de línea del archivo; el encabezado es la línea 1.

### Formato del archivo

- UTF-8 (con o sin BOM), separador `;`, coma decimal y campos entre comillas dobles si hace falta.
- 39 columnas, con este encabezado exacto:

```
tipo_carga;ejercicio;mercado;instrumento;fecha_pago;secuencia;numero_dividendo;valor_historico;descripcion;c8;c9;…;c37
```

| Campo | Regla |
|---|---|
| `tipo_carga` | `MONTOS` o `FACTORES`, exactamente así (en mayúsculas) |
| `ejercicio` | Entero de 4 dígitos |
| `mercado` | `ACN`, `CFI` o `FM`, exactamente así |
| `instrumento` | Obligatorio; debe existir para ese mercado |
| `fecha_pago` | `dd-mm-aaaa` y una fecha real |
| `secuencia` | Entero mayor a 10000 |
| `numero_dividendo` | Entero mayor a 0 |
| `valor_historico` | Mayor o igual a 0, con coma decimal y sin separador de miles |
| `descripcion` | Obligatoria, hasta 200 caracteres; no puede empezar con `=`, `+`, `-` ni `@` (protección contra inyección CSV) |
| `c8`…`c37` | Obligatorias, numéricas, no negativas y sin punto. **MONTOS**: hasta 4 decimales, y la suma de c8–c19 debe ser mayor a 0. **FACTORES**: hasta 8 decimales, cada factor entre 0 y 1, y la suma de c8–c19 ≤ 1 |

Cada fila acumula **todos** sus errores (campo y mensaje). Si una fila repite instrumento, ejercicio y secuencia de otra fila del mismo archivo, se marca como error en su segunda aparición.

Archivos de ejemplo en `backend/calificaciones/fixtures/`:

- `carga_masiva_prueba_nuam.csv`: 33 filas, 20 válidas y 13 con error. Incluye la fila EMPRESA-HDU, que debe dar c8 = 0,52277431.
- `carga_masiva_errores_nuam.csv`: 38 filas, 5 válidas y 33 con error, con un caso por cada regla.

---

## Auditoría

`GET /api/v1/auditoria?accion=CREAR|MODIFICAR|ELIMINAR|ACCESO_DENEGADO|CARGA_MASIVA`

Cada registro trae `id`, `fecha`, `usuario`, `accion`, `instrumento`, `secuencia` y `detalle`. El `detalle` incluye los valores anteriores y nuevos, o el motivo del acceso denegado. Las respuestas traen como máximo 1000 registros.
