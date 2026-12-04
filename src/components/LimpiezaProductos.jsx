import { useState } from "react";
import { actualizar, ahora, confirmar, consultar } from "../lib/api.js";
import { sincronizarProductos } from "../lib/productos.js";

// Escrituras por envío a Firestore
const LOTE = 200;

const NOMBRES_CAMPO = {
  nombre: "Nombre",
  categoria: "Categoría",
  unidad: "Unidad",
  stockActual: "Stock",
  activo: "Activo",
  posicion: "Orden",
};

const mostrar = (campo, valor) => {
  if (campo === "activo") return valor === false ? "desactivado" : "activo";
  if (valor === undefined || valor === null || valor === "") return "—";
  return String(valor);
};

// Para comparar lo que había en el respaldo con lo que hay ahora
const igual = (a, b) => {
  if ((a === undefined || a === null) && (b === undefined || b === null)) return true;
  if (typeof a === "number" || typeof b === "number") return Number(a) === Number(b);
  return a === b;
};

// Aplica un archivo de limpieza de productos preparado a partir de un respaldo.
// Antes de cambiar cada producto revisa que siga como estaba en el respaldo;
// si alguien lo modificó después (una venta, una edición), lo deja como está.
export default function LimpiezaProductos({ respaldoHecho }) {
  const [plan, setPlan] = useState(null); // { cambios, aplicar, conflictos, faltan }
  const [verTodos, setVerTodos] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [progreso, setProgreso] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  async function leerArchivo(e) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    setPlan(null);
    setMensaje("");
    setError("");
    if (!archivo) return;

    setCargando(true);
    try {
      const datos = JSON.parse(await archivo.text());
      if (datos?.tipo !== "limpieza-productos" || !Array.isArray(datos.cambios)) {
        throw new Error("Ese archivo no es una limpieza de productos.");
      }

      const actuales = Object.fromEntries((await consultar("productos")).map((p) => [p.id, p]));
      const aplicar = [];
      const conflictos = [];
      const faltan = [];
      for (const c of datos.cambios) {
        const actual = actuales[c.id];
        if (!actual) {
          faltan.push(c);
          continue;
        }
        const distintos = Object.keys(c.antes || {}).filter((k) => !igual(actual[k], c.antes[k]));
        if (distintos.length) conflictos.push({ ...c, distintos, actual });
        else aplicar.push(c);
      }
      setPlan({ cambios: datos.cambios, aplicar, conflictos, faltan });
    } catch (err) {
      setError("No se pudo leer el archivo: " + err.message);
    } finally {
      setCargando(false);
    }
  }

  async function aplicarCambios() {
    if (!plan?.aplicar.length) return;
    if (!respaldoHecho) return setError("Primero descargá el respaldo en esta sesión (paso 1).");
    if (!confirm(`¿Aplicar los cambios a ${plan.aplicar.length} productos?`)) return;

    setAplicando(true);
    setError("");
    let hechos = 0;
    try {
      for (let i = 0; i < plan.aplicar.length; i += LOTE) {
        const lote = plan.aplicar.slice(i, i + LOTE);
        await confirmar(
          lote.map((c) => actualizar("productos", c.id, { ...c.cambios, actualizadoEn: ahora() }))
        );
        hechos += lote.length;
        setProgreso(`${hechos} de ${plan.aplicar.length}`);
      }
      setMensaje(
        `Listo: se actualizaron ${hechos} productos.` +
          (plan.conflictos.length ? ` ${plan.conflictos.length} se dejaron como estaban porque cambiaron después del respaldo.` : "")
      );
      setPlan(null);
      sincronizarProductos(true);
    } catch (err) {
      setError(`Se aplicaron ${hechos} y se detuvo: ${err.message}. Podés volver a cargar el archivo para terminar.`);
    } finally {
      setAplicando(false);
      setProgreso("");
    }
  }

  // Cuántos productos cambian en cada campo
  const conteo = {};
  for (const c of plan?.aplicar || []) {
    for (const k of Object.keys(c.cambios)) {
      const etiqueta = k === "activo" ? "Se desactivan" : NOMBRES_CAMPO[k] || k;
      conteo[etiqueta] = (conteo[etiqueta] || 0) + 1;
    }
  }

  // En la lista se muestran los cambios que importan (el orden se cambia en casi todos)
  const visibles = (plan?.aplicar || []).filter((c) => Object.keys(c.cambios).some((k) => k !== "posicion"));
  const lista = verTodos ? visibles : visibles.slice(0, 40);

  return (
    <div className="card">
      <h3>3. Limpiar y ordenar productos</h3>
      <p>
        Cargá el archivo de limpieza que se preparó a partir de un respaldo. Primero se muestran los cambios;
        no se guarda nada hasta tocar "Aplicar".
      </p>

      <label className="btn bloque" style={{ cursor: "pointer" }}>
        {cargando ? "Revisando..." : "Cargar archivo de limpieza"}
        <input type="file" accept=".json,application/json" onChange={leerArchivo} style={{ display: "none" }} disabled={cargando || aplicando} />
      </label>

      {plan && (
        <div className="stack" style={{ gap: 10, marginTop: 12 }}>
          <p>
            <strong>{plan.aplicar.length}</strong> productos con cambios.
          </p>
          <table className="tabla">
            <tbody>
              {Object.entries(conteo).map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {plan.conflictos.length > 0 && (
            <p className="error" style={{ fontSize: 14 }}>
              {plan.conflictos.length} productos cambiaron después del respaldo (por ejemplo, se vendieron) y se dejan
              como están: {plan.conflictos.slice(0, 8).map((c) => c.nombre).join(", ")}
              {plan.conflictos.length > 8 ? "…" : ""}
            </p>
          )}
          {plan.faltan.length > 0 && (
            <p style={{ fontSize: 14 }}>{plan.faltan.length} productos del archivo ya no existen y se saltan.</p>
          )}

          <div>
            {lista.map((c) => (
              <div key={c.id} className="item" style={{ cursor: "default" }}>
                <strong>{c.cambios.nombre || c.nombre}</strong>
                {Object.entries(c.cambios)
                  .filter(([k]) => k !== "posicion")
                  .map(([k, v]) => (
                    <small key={k} style={{ display: "block" }}>
                      {NOMBRES_CAMPO[k] || k}: {mostrar(k, c.antes?.[k])} → {mostrar(k, v)}
                    </small>
                  ))}
                {(c.notas || []).map((n) => (
                  <small key={n} style={{ display: "block", color: "var(--red-500)" }}>Revisar: {n}</small>
                ))}
              </div>
            ))}
            {visibles.length > lista.length && (
              <button className="btn bloque" onClick={() => setVerTodos(true)}>
                Ver los {visibles.length} cambios
              </button>
            )}
          </div>

          {!respaldoHecho && <p className="error">Para aplicar, primero descargá el respaldo (paso 1).</p>}
          <div className="acciones">
            <button className="btn" disabled={aplicando} onClick={() => setPlan(null)}>Cancelar</button>
            <button className="btn primary" disabled={!respaldoHecho || aplicando || !plan.aplicar.length} onClick={aplicarCambios}>
              {aplicando ? `Aplicando... ${progreso}` : `Aplicar ${plan.aplicar.length} cambios`}
            </button>
          </div>
        </div>
      )}

      {error && <p className="error" style={{ marginTop: 10 }}>{error}</p>}
      {mensaje && <p className="ok" style={{ marginTop: 10 }}>{mensaje}</p>}
    </div>
  );
}
