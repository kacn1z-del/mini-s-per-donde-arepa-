import { useEffect, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { auth } from "./firebase.js";
import { ROL } from "./lib/constants.js";
import { leerDoc, usePolling } from "./lib/api.js";
import Caja from "./pages/Caja.jsx";
import Productos from "./pages/Productos.jsx";
import Inventario from "./pages/Inventario.jsx";
import Compras from "./pages/Compras.jsx";
import Resumen from "./pages/Resumen.jsx";
import Personal from "./pages/Personal.jsx";
import Listados from "./pages/Listados.jsx";
import Configuracion from "./pages/Configuracion.jsx";
import Mantenimiento from "./pages/Mantenimiento.jsx";
import ControlHorario from "./pages/ControlHorario.jsx";
import Usuarios from "./pages/Usuarios.jsx";
import Facturacion from "./pages/Facturacion.jsx";

const VISTAS = {
  resumen: { label: "Resumen", icono: "◔", roles: [ROL.ADMIN] },
  caja: { label: "Caja", icono: "₡", roles: [ROL.ADMIN, ROL.CAJA] },
  productos: { label: "Productos", icono: "📦", roles: [ROL.ADMIN] },
  inventario: { label: "Inventario", icono: "▦", roles: [ROL.ADMIN] },
  compras: { label: "Compras", icono: "🧾", roles: [ROL.ADMIN] },
  listados: { label: "Listados", icono: "▤", roles: [ROL.ADMIN] },
  facturacion: { label: "Facturación", icono: "📄", roles: [ROL.ADMIN] },
  configuracion: { label: "Configuración", icono: "⚙", roles: [ROL.ADMIN] },
  mantenimiento: { label: "Mantenimiento", icono: "⟳", roles: [ROL.ADMIN] },
  controlHorario: { label: "Control horario", icono: "⏱", roles: [ROL.ADMIN, ROL.CAJA] },
  usuarios: { label: "Usuarios", icono: "🔑", roles: [ROL.ADMIN] },
  personal: { label: "Empleados", icono: "👥", roles: [ROL.ADMIN] },
};

function Login() {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  async function entrar(e) {
    e.preventDefault();
    setError("");
    setCargando(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pass);
    } catch (err) {
      setError("No se pudo entrar: " + (err.code || err.message));
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="login">
      <form className="card login-card" onSubmit={entrar}>
        <img className="login-logo" src="/logo.jpg" alt="Licorera Donde Arepa" />
        <h1>Licorera Donde Arepa</h1>
        <p>Ingresá con tu cuenta del POS.</p>
        <input
          type="email"
          placeholder="Correo"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Contraseña"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          required
        />
        {error && <p className="error">{error}</p>}
        <button className="btn primary bloque" disabled={cargando}>
          {cargando ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </div>
  );
}

function SinPermiso({ user, info, onSalir }) {
  return (
    <div className="login">
      <div className="card login-card">
        <p>Tu usuario no tiene permisos. Pedí acceso al administrador.</p>
        <p style={{ fontSize: 13, wordBreak: "break-all" }}>
          <strong>Correo:</strong> {user.email}
          <br />
          <strong>UID:</strong> {user.uid}
          <br />
          <strong>Proyecto:</strong> {import.meta.env.VITE_FIREBASE_PROJECT_ID}
          <br />
          <strong>Documento encontrado:</strong> {info?.existe ? "sí" : "no"}
          <br />
          <strong>Datos:</strong> {info?.datos ? JSON.stringify(info.datos) : "ninguno"}
        </p>
        <button className="btn bloque" onClick={onSalir}>Salir</button>
      </div>
    </div>
  );
}

function Pantalla({ children }) {
  return <div className="login"><div className="card login-card">{children}</div></div>;
}

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = todavía cargando
  const [vista, setVista] = useState("resumen");

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  const uid = user?.uid;
  // Con el perfil ya leído se revisa cada 5 minutos: cada 30 segundos gastaba casi un tercio
  // de las lecturas del día. Si la lectura falla, se reintenta cada 30 segundos.
  const [perfilLeido, setPerfilLeido] = useState(false);
  const perfilQ = usePolling(
    async () => {
      if (!uid) {
        setPerfilLeido(false);
        return null;
      }
      const datos = await leerDoc("staff", uid);
      setPerfilLeido(true);
      return { existe: !!datos, datos };
    },
    [uid, perfilLeido],
    perfilLeido ? 5 * 60 * 1000 : 30000
  );

  if (user === undefined) {
    return <div className="login"><p>Cargando...</p></div>;
  }
  if (!user) return <Login />;

  const perfil = perfilQ.datos;
  if (!perfil) {
    return (
      <Pantalla>
        {perfilQ.error ? (
          <>
            <p className="error">No se pudo leer tu perfil:</p>
            <pre style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{perfilQ.error}</pre>
          </>
        ) : (
          <p>Cargando perfil...</p>
        )}
        <button className="btn bloque" onClick={() => signOut(auth)}>Salir</button>
      </Pantalla>
    );
  }

  const staff = perfil.existe
    ? { uid: user.uid, ...perfil.datos }
    : { uid: user.uid, sinPerfil: true };

  if (staff.sinPerfil || staff.activo === false) {
    return (
      <SinPermiso
        user={user}
        info={{ existe: perfil.existe, datos: perfil.datos }}
        onSalir={() => signOut(auth)}
      />
    );
  }

  const vistasPermitidas = Object.entries(VISTAS).filter(([, v]) => v.roles.includes(staff.rol));
  const vistaActual = vistasPermitidas.some(([id]) => id === vista)
    ? vista
    : vistasPermitidas[0]?.[0];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar__brand">
          <img className="sidebar__logo" src="/logo.jpg" alt="Licorera Donde Arepa" />
          <div>
            <div className="sidebar__title">Donde Arepa</div>
            <div className="sidebar__subtitle">POS Minisúper</div>
          </div>
        </div>

        <nav className="sidebar__nav" aria-label="Secciones">
          {vistasPermitidas.map(([id, v]) => (
            <button
              key={id}
              className={"sidebar__link" + (vistaActual === id ? " is-active" : "")}
              aria-current={vistaActual === id ? "page" : undefined}
              onClick={() => setVista(id)}
            >
              <span className="sidebar__icon">{v.icono}</span>
              <span>{v.label}</span>
            </button>
          ))}
        </nav>

        <footer className="sidebar__footer">
          <p>Conectado como</p>
          <p className="sidebar__project">{user.email}</p>
          <button className="btn" onClick={() => signOut(auth)}>Cerrar sesión</button>
        </footer>
      </aside>

      <main className="app-main">
        <div className="contenido stack">
          {vistaActual === "resumen" && <Resumen />}
          {vistaActual === "caja" && <Caja staff={staff} />}
          {vistaActual === "productos" && <Productos />}
          {vistaActual === "inventario" && <Inventario staff={staff} />}
          {vistaActual === "compras" && <Compras staff={staff} />}
          {vistaActual === "listados" && <Listados />}
          {vistaActual === "facturacion" && <Facturacion />}
          {vistaActual === "configuracion" && <Configuracion />}
          {vistaActual === "mantenimiento" && <Mantenimiento />}
          {vistaActual === "controlHorario" && <ControlHorario staff={staff} />}
          {vistaActual === "usuarios" && <Usuarios staff={staff} />}
          {vistaActual === "personal" && <Personal staff={staff} />}
        </div>
      </main>
    </div>
  );
}
