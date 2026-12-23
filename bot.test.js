// Pruebas sin internet ni claves reales: Meta, Gemini y Claude son simulados.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const carpeta = mkdtempSync(join(tmpdir(), "bot-")); // nunca toca tus datos reales

Object.assign(process.env, {
  IA: process.env.PROBAR_IA || "gemini",
  GEMINI_API_KEY: "g-prueba", ANTHROPIC_API_KEY: "a-prueba", GEMINI_MODELO: "", CLAUDE_MODELO: "",
  WHATSAPP_TOKEN: "w-prueba", WHATSAPP_PHONE_ID: "111", WHATSAPP_APP_SECRET: "secreto", WHATSAPP_VERIFY_TOKEN: "palabra",
  WHATSAPP_APP_ID: "222", WHATSAPP_CUENTA_ID: "333",
  MAX_RESPUESTAS_DIA: "90", CARPETA_DATOS: carpeta,
});
const { conectar, decidir, firmaValida, probar, registrarNumero, responder, separar, servidor } = await import("./bot.js");
const { ficha, guardarNegocio, leerNegocio, listar } = await import("./datos.js");
const { crearPanel } = await import("./panel.js");
const panel = crearPanel(decidir, probar);

const real = globalThis.fetch;
let ia, enviados, fallaIA, fallaMeta, base, basePanel, dice, n = 0;
globalThis.fetch = async (url, op) => {
  const u = new URL(url);
  if (u.hostname === "localhost") return real(url, op);
  const cuerpo = JSON.parse(op.body);
  if (u.hostname === "graph.facebook.com") { enviados.push({ url, op, cuerpo }); return Response.json({}, { status: fallaMeta-- > 0 ? 400 : 200 }); }
  ia.push({ url, op, cuerpo });
  if (fallaIA === "saturada") { fallaIA = false; return Response.json({ error: { message: "saturada" } }, { status: 503 }); }
  if (fallaIA) return Response.json({ error: { message: "cuota agotada" } }, { status: 429 });
  await new Promise((r) => setTimeout(r, 10));
  const text = dice ?? "Hola " + ia.length;
  return u.hostname === "api.anthropic.com"
    ? Response.json({ content: [{ type: "thinking", thinking: "x" }, { type: "text", text }] })
    : Response.json({ candidates: [{ content: { parts: [{ text: "x", thought: true }, { text }] } }] });
};

before(async () => {
  await new Promise((r) => servidor.listen(0, r)); base = `http://localhost:${servidor.address().port}/webhook`;
  await new Promise((r) => panel.listen(0, r)); basePanel = `http://localhost:${panel.address().port}`;
});
after(() => { servidor.close(); panel.close(); rmSync(carpeta, { recursive: true }); });
beforeEach(() => { ia = []; enviados = []; fallaIA = false; fallaMeta = 0; dice = undefined; });

const firmar = (t) => "sha256=" + createHmac("sha256", "secreto").update(t).digest("hex");
const mensaje = (extra) => ({ from: "56900000000", from_user_id: "CL.abc" + n, id: "wamid." + ++n, type: "text", text: { body: "¿Abren hoy?" }, ...extra });
const aviso = (ms, telefono = "111") => JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: telefono }, messages: ms } }] }] });
async function mandar(cuerpo, firma = firmar(cuerpo)) {
  const r = await fetch(base, { method: "POST", body: cuerpo, headers: { "x-hub-signature-256": firma } });
  await new Promise((r) => setTimeout(r, 80));
  return r.status;
}

test("verifica el webhook solo con la palabra correcta", async () => {
  const q = (t) => fetch(`${base}?hub.mode=subscribe&hub.challenge=123&hub.verify_token=${t}`);
  assert.equal(await (await q("palabra")).text(), "123");
  assert.equal((await q("otra")).status, 403);
});

test("rechaza mensajes falsos o alterados", async () => {
  const c = aviso([mensaje()]);
  assert.equal(await mandar(c, "sha256=00"), 401);
  assert.equal(await mandar(c.replace("hoy", "ayer"), firmar(c)), 401);
  assert.equal((await fetch(base, { method: "POST", body: c })).status, 401);
  assert.equal(firmaValida(Buffer.from(c), undefined), false);
  assert.equal(ia.length + enviados.length, 0);
});

test("contesta al teléfono, sin exponer claves en la dirección", async () => {
  assert.equal(await mandar(aviso([mensaje()])), 200);
  assert.equal(enviados[0].cuerpo.to, "+56900000000");
  assert.equal(enviados[0].cuerpo.text.body, "Hola 1");
  assert.match(enviados[0].url, /\/111\/messages$/);
  assert.doesNotMatch(ia[0].url, /prueba/);
  assert.match(JSON.stringify(ia[0].cuerpo), /Pizzería La Esquina/);
  assert.match(JSON.stringify(ia[0].cuerpo), new RegExp("Ahora es .*" + new Date().getFullYear()));
});

test("contesta a quien oculta su teléfono con nombre de usuario", async () => {
  await mandar(aviso([mensaje({ from: undefined, from_user_id: "CL.oculto" })]));
  assert.equal(enviados[0].cuerpo.recipient, "CL.oculto");
  assert.ok(!("to" in enviados[0].cuerpo));
});

test("no repite, no contesta por otro número y mantiene el orden", async () => {
  const m = mensaje();
  await mandar(aviso([m])); await mandar(aviso([m]));
  assert.equal(enviados.length, 1);
  await mandar(aviso([mensaje()], "999"));
  assert.equal(enviados.length, 1);
  await mandar(aviso(["uno", "dos"].map((body) => mensaje({ from_user_id: "CL.orden", text: { body } }))));
  assert.deepEqual(enviados.slice(1).map((e) => e.cuerpo.text.body), ["Hola 2", "Hola 3"]);
  assert.match(JSON.stringify(ia[2].cuerpo), /uno.*Hola 2.*dos/);
});

test("avisa si llega un audio, sin gastar IA", async () => {
  await mandar(aviso([mensaje({ type: "audio", text: undefined })]));
  assert.match(enviados[0].cuerpo.text.body, /solo leo mensajes de texto/);
  assert.equal(ia.length, 0);
});

test("si la IA falla, se disculpa y no guarda el turno", async () => {
  fallaIA = true;
  assert.match(await responder("falla", "primero"), /no puedo responder/);
  fallaIA = false;
  await responder("falla", "segundo");
  assert.doesNotMatch(JSON.stringify(ia.at(-1).cuerpo), /primero/);
});

test("si la IA está saturada, insiste una vez", async () => {
  fallaIA = "saturada";
  assert.equal(await responder("saturada", "hola"), "Hola 2");
});

test("recorta mensajes enormes y soporta avisos rotos", async () => {
  await responder("largo", "z".repeat(5000));
  assert.ok(!JSON.stringify(ia[0].cuerpo).includes("z".repeat(1001)));
  assert.equal(await mandar("{roto"), 400);
  assert.equal(await mandar("{}"), 200);
});

// ---- Pedidos ----
const DUENO = "56911111111";
async function pide(linea, si = "sí, confirmo") { // el bot pregunta, el cliente dice que sí y la IA envía la línea
  dice = "¿Confirmas el pedido?"; await cliente("quiero eso");
  dice = linea; await cliente(si);
}
const cliente = (body) => mandar(aviso([mensaje({ from: "56922222222", from_user_id: "CL.cliente", text: { body } })]));
const dueno = (extra) => mandar(aviso([mensaje({ from: DUENO, from_user_id: "CL.dueno", ...extra })]));
const escribe = (body) => dueno({ text: { body } });
const pulsa = (id) => dueno({ type: "interactive", text: undefined, interactive: { type: "button_reply", button_reply: { id } } });
const textos = (tel) => enviados.filter((e) => e.cuerpo.to === "+" + tel && e.cuerpo.type === "text").map((e) => e.cuerpo.text.body);
const botones = () => enviados.filter((e) => e.cuerpo.type === "interactive").map((e) => e.cuerpo);

test("separa la línea del pedido de lo que lee el cliente", () => {
  assert.deepEqual(separar("Perfecto.\n[[PEDIDO]] 2 pepperoni | retiro | 21.800\nresto"), { visible: "Perfecto.", pedido: { detalle: "2 pepperoni | retiro", total: "21.800" } });
  assert.equal(separar("[[PEDIDO]] 1 bebida").pedido.total, "sin total");
  assert.deepEqual(separar("Hola"), { visible: "Hola" });
});

test("el dueño recibe el pedido con botones y su decisión llega al cliente una sola vez", async () => {
  guardarNegocio({ ...leerNegocio(), dueno: "+56 9 1111 1111" });
  dice = "Gracias.\n[[PEDIDO]] 2 pepperoni con reparto | 23.800";
  await cliente("quiero 2 pepperoni con reparto"); // la IA se adelanta: todavía no hay un sí
  assert.equal(listar().length + botones().length, 0);
  assert.match(textos("56922222222")[0], /23\.800\n¿Confirmas que lo envíe/);
  await cliente("sí, confirmo");
  assert.match(textos("56922222222")[1], /^Gracias\.\n\nEnvié tu pedido 1 al local/);
  assert.equal(botones()[0].to, "+" + DUENO);
  assert.match(botones()[0].interactive.body.text, /\+56922222222\n2 pepperoni con reparto\nTotal: 23\.800/);
  const ids = botones()[0].interactive.action.buttons.map((b) => b.reply.id);
  assert.deepEqual(ids, ["si:1:1", "no:1:1", "responder:1:1"]);
  assert.equal(JSON.parse(readFileSync(join(carpeta, "pedidos.json"), "utf8"))[0].estado, "pendiente");
  await pulsa("si:1:1");
  assert.match(textos("56922222222").at(-1), /aceptó tu pedido 1/);
  await pulsa("no:1:1");
  assert.match(textos(DUENO).at(-1), /ya está aceptado/);
  assert.equal(textos("56922222222").length, 3);
});

test("negociar: mensaje libre, oferta nueva y aviso viejo que ya no vale", async () => {
  await pide("[[PEDIDO]] 1 zapatilla | OFERTA 20.000 (precio normal 30.000)");
  await pulsa("responder:2:1");
  assert.match(textos(DUENO).at(-1), /Escribe el mensaje/);
  await escribe("Te la dejo en 25.000");
  assert.match(textos("56922222222").at(-1), /sobre tu pedido 2:\nTe la dejo en 25\.000/);
  dice = "[[PEDIDO]] 1 zapatilla | 25.000";
  await cliente("acepto");
  assert.match(JSON.stringify(ia.at(-1).cuerpo), /El local le escribió al cliente: Te la dejo en 25\.000/);
  assert.match(botones().at(-1).interactive.body.text, /Pedido 2 \(cambió\)/);
  await pulsa("si:2:1"); // el botón de la oferta anterior
  assert.match(textos(DUENO).at(-1), /cambió/);
  assert.equal(listar()[1].estado, "pendiente");
  await escribe("sí 2 Gracias por comprar");
  assert.match(textos("56922222222").at(-1), /aceptó tu pedido 2[\s\S]*25\.000\nGracias por comprar/);
});

test("si la IA repite el total viejo tras un mensaje del local, el aviso sale igual", async () => {
  await pide("[[PEDIDO]] 1 gorra | OFERTA 7.000 (precio normal 8.900)");
  const n = listar().at(-1).n;
  await decidir(n, "responder", "te la dejo en 8.000");
  const linea = dice;
  dice = "Entiendo.";
  await cliente("no, muy caro");
  assert.match(textos(DUENO).at(-1), new RegExp(`pedido ${n} contestó: no, muy caro`));
  dice = linea;
  await cliente("sí");
  assert.match(JSON.stringify(ia.at(-1).cuerpo.contents ?? ia.at(-1).cuerpo.messages), /te la dejo en 8\.000/);
  assert.match(botones().at(-1).interactive.body.text, /\(cambió\)[\s\S]*te la dejo en 8\.000/);
  const cuantos = botones().length;
  await cliente("sí"); // sin nada nuevo no se repite el aviso
  assert.equal(botones().length, cuantos);
  await decidir(n, "no");
});

test("nadie más puede decidir, y el dueño también puede escribir como cliente", async () => {
  await pide("[[PEDIDO]] 1 margarita | 8.900");
  dice = undefined;
  await cliente("sí 4");
  await mandar(aviso([mensaje({ from: "56933333333", type: "interactive", text: undefined, interactive: { button_reply: { id: "si:4:1" } } })]));
  assert.equal(listar()[3].estado, "pendiente");
  const antes = ia.length;
  await escribe("sí");
  assert.equal(ia.length, antes + 1);
  await pulsa("responder:4:1");
  await escribe("cancelar");
  assert.match(textos(DUENO).at(-1), /no envié nada/);
});

test("si no se puede avisar al cliente, el pedido no cambia", async () => {
  fallaMeta = 1;
  assert.equal((await decidir(4, "si")).ok, false);
  assert.equal(listar()[3].estado, "pendiente");
  assert.equal((await decidir(4, "borrar")).ok, false);
  assert.equal((await decidir(99, "si")).ok, false);
});

test("la IA conoce la regla de precios, pero no el teléfono del dueño", async () => {
  await responder("fijo", "hola");
  assert.match(JSON.stringify(ia.at(-1).cuerpo), /precios son fijos/);
  guardarNegocio({ ...leerNegocio(), negociar: true });
  await responder("oferta", "hola");
  assert.match(JSON.stringify(ia.at(-1).cuerpo), /acepta ofertas/);
  assert.doesNotMatch(JSON.stringify(ia.at(-1).cuerpo) + ficha(leerNegocio()), new RegExp(DUENO));
});

test("el panel guarda, prueba y decide, solo desde este equipo", async () => {
  const pedir = (ruta, datos, headers = { "content-type": "application/json" }) => real(basePanel + ruta, datos && { method: "POST", headers, body: JSON.stringify(datos) });
  assert.match(await (await pedir("/")).text(), /Panel de tu bot/);
  const { negocio } = await (await pedir("/datos")).json();
  assert.equal((await pedir("/negocio", { ...negocio, nombre: " " })).status, 400);
  assert.equal((await pedir("/negocio", { ...negocio, dueno: "123" })).status, 400);
  assert.equal((await pedir("/negocio", { ...negocio, nombre: "Tienda Sol" })).status, 200);
  assert.equal(leerNegocio().nombre, "Tienda Sol");
  assert.equal((await pedir("/negocio", negocio, { "content-type": "text/plain" })).status, 415); // así llegaría desde otra página
  dice = "[[PEDIDO]] algo | 1";
  const cuantos = listar().length;
  assert.match((await (await pedir("/probar", { id: 1, texto: "hola" })).json()).texto, /¿Confirmas/);
  assert.match((await (await pedir("/probar", { id: 1, texto: "sí" })).json()).texto, /\[Prueba\]/);
  assert.equal(listar().length + enviados.length, cuantos);
  assert.equal((await pedir("/pedido", { n: 4, accion: "no", version: 1 })).status, 200);
  assert.equal((await pedir("/pedido", { n: 4, accion: "si", version: 1 })).status, 409);
  const { status } = await new Promise((r) => http.get(basePanel + "/datos", { headers: { host: "malo.example" } }, (x) => r({ status: x.statusCode })));
  assert.equal(status, 403);
});

test("limita por persona y por día", async () => {
  for (let i = 0; i < 20; i++) await responder("pesado", "hola");
  assert.match(await responder("pesado", "hola"), /en una hora/);
  assert.equal(await responder("pesado", "hola"), null);
  assert.equal(ia.length, 20);
  for (let i = 0; i < 90; i++) await responder("otro" + i, "hola");
  assert.ok(ia.length < 90);
  assert.match(await responder("nuevo", "hola"), /no puedo responder/);
});

test("activa el número propio solo con un PIN de 6 números", async () => {
  await assert.rejects(registrarNumero("123"), /6 números/);
  assert.equal(enviados.length, 0);
  await registrarNumero("123456");
  assert.match(enviados[0].url, /\/111\/register$/);
  assert.deepEqual(enviados[0].cuerpo, { messaging_product: "whatsapp", pin: "123456" });
});

test("le avisa a Meta la dirección, reintenta y enlaza la cuenta", async () => {
  fallaMeta = 2; // la dirección nueva todavía no responde
  await conectar("https://x.trycloudflare.com", 5, 1);
  assert.deepEqual(enviados.map((e) => e.url.split("/").slice(-2).join("/")), [...Array(3).fill("222/subscriptions"), "333/subscribed_apps"]);
  assert.equal(enviados[2].cuerpo.callback_url, "https://x.trycloudflare.com/webhook");
  assert.equal(enviados[2].cuerpo.fields, "messages");
  assert.equal(enviados[2].op.headers.authorization, "Bearer 222|secreto");
  fallaMeta = 9;
  await conectar("https://x.trycloudflare.com", 2, 1); // se rinde sin tumbar el bot
  assert.equal(enviados.length, 6);
});
