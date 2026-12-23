// Los datos del negocio (negocio.json) y los pedidos (pedidos.json). Ninguno se sube a Git.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const programa = fileURLToPath(new URL(".", import.meta.url));
const carpeta = process.env.CARPETA_DATOS || programa;
const NEGOCIO = join(carpeta, "negocio.json");
const PEDIDOS = join(carpeta, "pedidos.json");
const leer = (archivo) => JSON.parse(readFileSync(archivo, "utf8"));
// Se escribe aparte y se renombra: un corte de luz no deja el archivo a medias.
function guardar(archivo, datos) {
  writeFileSync(archivo + ".tmp", JSON.stringify(datos, null, 2));
  renameSync(archivo + ".tmp", archivo);
}

// ---------- Negocio ----------

const CAMPOS = { tipo: 60, nombre: 100, descripcion: 500, horario: 300, direccion: 300, entrega: 300, pago: 300, contacto: 200, moneda: 30, notas: 2000 };
const texto = (v, largo) => String(v ?? "").trim().slice(0, largo);

export const leerNegocio = () => leer(existsSync(NEGOCIO) ? NEGOCIO : join(programa, "negocio.ejemplo.json"));

/** Guarda lo que llega del panel. Lanza un error con el texto que verá la persona. */
export function guardarNegocio(d) {
  const n = Object.fromEntries(Object.entries(CAMPOS).map(([c, largo]) => [c, texto(d[c], largo)]));
  if (!n.nombre) throw new Error("Escribe el nombre del negocio.");
  n.productos = (Array.isArray(d.productos) ? d.productos : []).slice(0, 200)
    .map((p) => ({ nombre: texto(p?.nombre, 100), precio: texto(p?.precio, 40), detalle: texto(p?.detalle, 200) }))
    .filter((p) => p.nombre);
  n.negociar = d.negociar === true;
  n.dueno = String(d.dueno ?? "").replace(/\D/g, "");
  if (n.dueno && !/^[1-9]\d{7,14}$/.test(n.dueno)) throw new Error("Escribe tu WhatsApp con el código de país, por ejemplo 56 9 1234 5678.");
  guardar(NEGOCIO, n);
  return n;
}

/** Lo que la IA sabe del negocio. El teléfono del dueño queda fuera a propósito. */
export function ficha(n) {
  const filas = [["Negocio", n.nombre], ["Tipo", n.tipo], ["Descripción", n.descripcion], ["Horario", n.horario], ["Dirección", n.direccion],
    ["Entrega", n.entrega], ["Pago", n.pago], ["Contacto humano", n.contacto], ["Moneda", n.moneda]];
  return [
    ...filas.filter(([, v]) => v).map(([c, v]) => `${c}: ${v}`),
    "Productos o servicios:",
    ...n.productos.map((p) => `- ${p.nombre}: ${p.precio || "sin precio en la ficha"}${p.detalle ? ` (${p.detalle})` : ""}`),
    ...(n.notas ? ["Notas:", n.notas] : []),
  ].join("\n");
}

// ---------- Pedidos ----------

// shortcut: todos los pedidos en un archivo que se reescribe entero; pasa a una base de datos si llegas a miles
const pedidos = existsSync(PEDIDOS) ? leer(PEDIDOS) : [];
export const guardarPedidos = () => guardar(PEDIDOS, pedidos);
export const listar = () => pedidos;
export const buscar = (n) => pedidos.find((p) => p.n === Number(n));
export const ultimoDe = (cliente) => pedidos.findLast((p) => p.cliente === cliente);

/** Crea el pedido, o actualiza el que ese cliente tiene pendiente. Devuelve null si no cambió nada. */
export function registrar(cliente, contacto, { detalle, total }) {
  let p = ultimoDe(cliente);
  if (p?.estado === "pendiente") {
    if (p.detalle === detalle && p.total === total) {
      if (!p.respondido) return null;
      // El cliente confirmó después de que el local le escribió, pero la IA repitió el total anterior: que el dueño lo vea y decida.
      total = `según tu mensaje «${p.mensajes.at(-1)}» (antes: ${total})`.slice(0, 300);
    }
    Object.assign(p, { detalle, total, version: p.version + 1, respondido: false });
  } else {
    p = { n: (pedidos.at(-1)?.n ?? 0) + 1, version: 1, estado: "pendiente", cliente, ...contacto, detalle, total, mensajes: [], creado: new Date().toISOString() };
    pedidos.push(p);
  }
  guardarPedidos();
  return p;
}
