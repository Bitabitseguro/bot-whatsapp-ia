// Pruebas sin internet ni claves reales: Meta, Gemini y Claude son simulados.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

Object.assign(process.env, {
  IA: process.env.PROBAR_IA || "gemini",
  GEMINI_API_KEY: "g-prueba", ANTHROPIC_API_KEY: "a-prueba", GEMINI_MODELO: "", CLAUDE_MODELO: "",
  WHATSAPP_TOKEN: "w-prueba", WHATSAPP_PHONE_ID: "111", WHATSAPP_APP_SECRET: "secreto", WHATSAPP_VERIFY_TOKEN: "palabra",
  WHATSAPP_APP_ID: "222", WHATSAPP_CUENTA_ID: "333",
  MAX_RESPUESTAS_DIA: "60",
});
const { conectar, firmaValida, responder, servidor } = await import("./bot.js");

const real = globalThis.fetch;
let ia, enviados, fallaIA, fallaMeta, base, n = 0;
globalThis.fetch = async (url, op) => {
  const u = new URL(url);
  if (u.hostname === "localhost") return real(url, op);
  const cuerpo = JSON.parse(op.body);
  if (u.hostname === "graph.facebook.com") { enviados.push({ url, op, cuerpo }); return Response.json({}, { status: fallaMeta-- > 0 ? 400 : 200 }); }
  ia.push({ url, op, cuerpo });
  if (fallaIA) return Response.json({ error: { message: "cuota agotada" } }, { status: 429 });
  await new Promise((r) => setTimeout(r, 10));
  return u.hostname === "api.anthropic.com"
    ? Response.json({ content: [{ type: "thinking", thinking: "x" }, { type: "text", text: "Hola " + ia.length }] })
    : Response.json({ candidates: [{ content: { parts: [{ text: "x", thought: true }, { text: "Hola " + ia.length }] } }] });
};

before(async () => { await new Promise((r) => servidor.listen(0, r)); base = `http://localhost:${servidor.address().port}/webhook`; });
after(() => servidor.close());
beforeEach(() => { ia = []; enviados = []; fallaIA = false; fallaMeta = 0; });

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

test("recorta mensajes enormes y soporta avisos rotos", async () => {
  await responder("largo", "z".repeat(5000));
  assert.ok(!JSON.stringify(ia[0].cuerpo).includes("z".repeat(1001)));
  assert.equal(await mandar("{roto"), 400);
  assert.equal(await mandar("{}"), 200);
});

test("limita por persona y por día", async () => {
  for (let i = 0; i < 20; i++) await responder("pesado", "hola");
  assert.match(await responder("pesado", "hola"), /en una hora/);
  assert.equal(await responder("pesado", "hola"), null);
  assert.equal(ia.length, 20);
  for (let i = 0; i < 60; i++) await responder("otro" + i, "hola");
  assert.ok(ia.length < 60);
  assert.match(await responder("nuevo", "hola"), /no puedo responder/);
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
