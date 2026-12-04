// Service worker de Donde Arepa POS.
//
// Guarda la "cáscara" de la app (HTML, JavaScript, estilos, logo e íconos)
// para que abra rápido y se pueda instalar en el celular o la compu.
// Los datos (Firebase, Hacienda, /api) siempre van por internet: nunca se
// guardan aquí, para que la caja no muestre precios o ventas viejas.

const VERSION = "v1";
const CACHE = `donde-arepa-${VERSION}`;
const BASICOS = ["/", "/manifest.webmanifest", "/logo.jpg", "/icono-192.png", "/icono-512.png"];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(BASICOS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;

  const url = new URL(pedido.url);
  // Solo archivos de la propia app; Firebase, Hacienda y las fuentes van directo
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Páginas: primero internet (así cada deploy nuevo se ve de una vez);
  // sin conexión se muestra la última versión guardada
  if (pedido.mode === "navigate") {
    evento.respondWith(
      fetch(pedido)
        .then((respuesta) => {
          const copia = respuesta.clone();
          caches.open(CACHE).then((cache) => cache.put("/", copia));
          return respuesta;
        })
        .catch(() => caches.match("/"))
    );
    return;
  }

  // Archivos de /assets llevan un código en el nombre que cambia con cada deploy:
  // si ya está guardado, sirve tal cual
  if (url.pathname.startsWith("/assets/")) {
    evento.respondWith(
      caches.match(pedido).then(
        (guardado) =>
          guardado ||
          fetch(pedido).then((respuesta) => {
            if (respuesta.ok) {
              const copia = respuesta.clone();
              caches.open(CACHE).then((cache) => cache.put(pedido, copia));
            }
            return respuesta;
          })
      )
    );
    return;
  }

  // Logo, íconos y manifiesto: se muestra lo guardado y se actualiza por detrás
  evento.respondWith(
    caches.match(pedido).then((guardado) => {
      const deRed = fetch(pedido)
        .then((respuesta) => {
          if (respuesta.ok) {
            const copia = respuesta.clone();
            caches.open(CACHE).then((cache) => cache.put(pedido, copia));
          }
          return respuesta;
        })
        .catch(() => guardado);
      return guardado || deRed;
    })
  );
});
