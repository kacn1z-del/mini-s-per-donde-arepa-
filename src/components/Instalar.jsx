import { useEffect, useState } from "react";

const CLAVE = "aviso_instalar_cerrado";
const DIAS_SIN_MOSTRAR = 14;

function yaInstalada() {
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function cerradoHacePoco() {
  try {
    const cuando = Number(localStorage.getItem(CLAVE) || 0);
    return Date.now() - cuando < DIAS_SIN_MOSTRAR * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

// iPhone o iPad en Safari (en iOS solo Safari agrega a la pantalla de inicio)
function esIosSafari() {
  const ua = window.navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

// Aviso para instalar la app: botón en Android y compu, instrucciones en iPhone
export default function Instalar() {
  const [evento, setEvento] = useState(null);
  const [mostrarIos, setMostrarIos] = useState(false);
  const [oculto, setOculto] = useState(() => yaInstalada() || cerradoHacePoco());

  useEffect(() => {
    if (oculto) return undefined;
    const alOfrecer = (e) => {
      e.preventDefault();
      setEvento(e);
    };
    const alInstalar = () => setOculto(true);
    window.addEventListener("beforeinstallprompt", alOfrecer);
    window.addEventListener("appinstalled", alInstalar);
    if (esIosSafari()) setMostrarIos(true);
    return () => {
      window.removeEventListener("beforeinstallprompt", alOfrecer);
      window.removeEventListener("appinstalled", alInstalar);
    };
  }, [oculto]);

  function cerrar() {
    try {
      localStorage.setItem(CLAVE, String(Date.now()));
    } catch {
      // sin almacenamiento: se cierra solo por esta vez
    }
    setOculto(true);
  }

  async function instalar() {
    if (!evento) return;
    evento.prompt();
    const { outcome } = await evento.userChoice;
    setEvento(null);
    if (outcome === "accepted") setOculto(true);
  }

  if (oculto || (!evento && !mostrarIos)) return null;

  return (
    <div className="aviso-instalar" role="dialog" aria-label="Instalar la app">
      <img src="/icono-192.png" alt="" />
      <div className="aviso-instalar__texto">
        <strong>Instalá Donde Arepa</strong>
        {evento ? (
          <span>Abre como app, sin barra del navegador.</span>
        ) : (
          <span>
            Tocá <b>Compartir</b> <span aria-hidden="true">⬆︎</span> y luego <b>Agregar a inicio</b>.
          </span>
        )}
      </div>
      {evento && (
        <button className="btn primary" onClick={instalar}>
          Instalar
        </button>
      )}
      <button className="aviso-instalar__cerrar" aria-label="Cerrar" onClick={cerrar}>
        ×
      </button>
    </div>
  );
}
