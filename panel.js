// Panel para diseñar el negocio y aprobar pedidos. Solo se abre desde este mismo equipo.
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { guardarNegocio, leerNegocio, listar } from "./datos.js";

export const PUERTO_PANEL = 3001;
const DIRECCION = `http://localhost:${PUERTO_PANEL}`;

export const crearPanel = (decidir, probar) => http.createServer(async (req, res) => {
  const fin = (codigo, datos) => res.writeHead(codigo, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(datos));
  try {
    // Otra página abierta en el navegador no debe poder leer ni aprobar pedidos.
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host ?? "")) return fin(403, { error: "Abre el panel desde este equipo." });
    if (req.method === "GET" && req.url === "/") {
      return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self' 'unsafe-inline'; frame-ancestors 'none'" })
        .end(readFileSync(new URL("panel.html", import.meta.url)));
    }
    if (req.method === "GET" && req.url === "/datos") return fin(200, { negocio: leerNegocio(), pedidos: listar().slice(-50).reverse() });
    if (req.method !== "POST") return fin(404, { error: "No existe." });
    if (req.headers["content-type"] !== "application/json") return fin(415, { error: "Formato no válido." });

    let cuerpo = "";
    for await (const parte of req.setEncoding("utf8")) if ((cuerpo += parte).length > 200_000) return fin(413, { error: "Son demasiados datos." });
    const d = JSON.parse(cuerpo);
    if (req.url === "/negocio") return fin(200, { negocio: guardarNegocio(d) });
    if (req.url === "/probar") return fin(200, { texto: await probar(`prueba-${Number(d.id)}`, String(d.texto ?? "")) });
    if (req.url === "/pedido") {
      const r = await decidir(d.n, d.accion, d.texto, d.version);
      return fin(r.ok ? 200 : 409, r.ok ? r : { error: r.texto });
    }
    fin(404, { error: "No existe." });
  } catch (e) {
    fin(400, { error: e.message });
  }
});

export function abrirNavegador() {
  const [programa, ...resto] = process.platform === "win32" ? ["cmd", "/c", "start", "", DIRECCION] : [process.platform === "darwin" ? "open" : "xdg-open", DIRECCION];
  spawn(programa, resto, { stdio: "ignore" }).on("error", () => console.log("Abre", DIRECCION));
}

/** Un solo programa a la vez usa los archivos: si el puerto está ocupado, llama a `ocupado`. */
export function iniciarPanel(decidir, probar, listo, ocupado) {
  crearPanel(decidir, probar)
    .on("error", (e) => (e.code === "EADDRINUSE" ? ocupado() : console.error("Panel:", e.message)))
    .listen(PUERTO_PANEL, "127.0.0.1", () => { console.log("Panel:", DIRECCION); listo(); });
}
