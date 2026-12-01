import { useEffect, useState } from "react";
import { consultar } from "./api.js";

// Lista de productos compartida por todas las pantallas.
//
// Leer los ~300 productos cada pocos segundos agotaba la cuota gratuita de
// Firestore (50 000 lecturas al día). Ahora la lista se guarda en este
// dispositivo y solo se piden los productos que cambiaron desde la última vez
// (cada cambio de producto guarda "actualizadoEn"). La lista completa se vuelve
// a leer como mucho cada 12 horas, o cuando el admin toca "Actualizar lista".

const CLAVE = "productos_cache_v1";
const REFRESCO_MS = 60 * 1000;
const COMPLETO_CADA_MS = 12 * 60 * 60 * 1000;

let estado = leerCache(); // { porId, hasta, completoEn }
let error = "";
let enCurso = null;
let temporizador = null;
let listaOrdenada = null; // se vuelve a ordenar solo cuando cambia algo
const oyentes = new Set();

function leerCache() {
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE) || "null");
    if (c && c.porId) return { porId: c.porId, hasta: c.hasta || 0, completoEn: c.completoEn || 0 };
  } catch {
    // sin almacenamiento o datos dañados: se empieza de cero
  }
  return { porId: {}, hasta: 0, completoEn: 0 };
}

function guardarCache() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(estado));
  } catch {
    // sin espacio: la lista vive solo en memoria
  }
}

const milis = (f) => (f instanceof Date ? f.getTime() : f ? new Date(f).getTime() || 0 : 0);

function avisar() {
  listaOrdenada = null;
  for (const oyente of oyentes) oyente();
}

function lista() {
  if (!listaOrdenada) {
    listaOrdenada = Object.values(estado.porId).sort((a, b) =>
      String(a.nombre || "").localeCompare(String(b.nombre || ""))
    );
  }
  return listaOrdenada;
}

// Trae los cambios. Con "completo" vuelve a leer todos los productos.
export function sincronizarProductos(completo = false) {
  if (enCurso) return enCurso;
  enCurso = (async () => {
    try {
      const todo = completo || !estado.completoEn || Date.now() - estado.completoEn > COMPLETO_CADA_MS;
      if (todo) {
        const docs = await consultar("productos");
        estado = {
          porId: Object.fromEntries(docs.map((d) => [d.id, d])),
          hasta: Math.max(0, ...docs.map((d) => milis(d.actualizadoEn))),
          completoEn: Date.now(),
        };
      } else {
        // ">=" para no perder dos cambios guardados en el mismo instante
        const docs = await consultar("productos", { where: [["actualizadoEn", ">=", new Date(estado.hasta)]] });
        const porId = { ...estado.porId };
        let hasta = estado.hasta;
        for (const d of docs) {
          porId[d.id] = d;
          hasta = Math.max(hasta, milis(d.actualizadoEn));
        }
        estado = { ...estado, porId, hasta };
      }
      error = "";
      guardarCache();
    } catch (e) {
      error = e.message;
    } finally {
      enCurso = null;
      avisar();
    }
  })();
  return enCurso;
}

function arrancar() {
  if (temporizador) return;
  sincronizarProductos();
  temporizador = setInterval(() => {
    if (document.visibilityState !== "hidden") sincronizarProductos();
  }, REFRESCO_MS);
  document.addEventListener("visibilitychange", alVolver);
}

function detener() {
  clearInterval(temporizador);
  temporizador = null;
  document.removeEventListener("visibilitychange", alVolver);
}

function alVolver() {
  if (document.visibilityState === "visible") sincronizarProductos();
}

// Misma forma que usePolling: { datos, error, recargar } y además recargarTodo
export function useProductos() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const oyente = () => setVersion((v) => v + 1);
    oyentes.add(oyente);
    arrancar();
    return () => {
      oyentes.delete(oyente);
      if (oyentes.size === 0) detener();
    };
  }, []);

  const datos = estado.completoEn || Object.keys(estado.porId).length ? lista() : null;
  return {
    datos,
    error,
    recargar: () => sincronizarProductos(false),
    recargarTodo: () => sincronizarProductos(true),
  };
}
