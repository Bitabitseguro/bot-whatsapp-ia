// Bot de WhatsApp con Gemini o Claude. Sin librerías externas: solo Node 22 o superior.
//   node bot.js panel  diseña tu negocio y revisa pedidos en el navegador
//   node bot.js chat   conversa en la terminal, sin WhatsApp
//   node bot.js registrar   activa tu número propio, para atender a cualquiera (una sola vez)
//   node bot.js enlazar ID   une tu cuenta de WhatsApp con tu app (una sola vez)
//   node bot.js encender   todo junto: el bot, el túnel y la conexión con Meta
//   node bot.js        solo recibe y contesta mensajes de WhatsApp
import http from "node:http";
import { spawn } from "node:child_process";
import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const aqui = (archivo) => new URL(archivo, import.meta.url);
if (existsSync(aqui(".env"))) process.loadEnvFile(aqui(".env"));
// Después de cargar .env, porque ahí puede estar CARPETA_DATOS.
const { buscar, ficha, guardarPedidos, leerNegocio, registrar, ultimoDe } = await import("./datos.js");
const { abrirNavegador, iniciarPanel } = await import("./panel.js");

const env = process.env;
const IA = (env.IA || "gemini").trim().toLowerCase();
const GRAPH = "https://graph.facebook.com/v27.0";
const HORA = 60 * 60 * 1000;
const MAX_POR_HORA = 20; // mensajes por persona
const MAX_POR_DIA = Number(env.MAX_RESPUESTAS_DIA || 200); // tope total, protege tu saldo
const MAX_LETRAS = 1000; // por mensaje recibido
const RECUERDA = 20; // mensajes de la conversación que se envían a la IA
const DISCULPA = "Ahora mismo no puedo responder. Por favor, intenta de nuevo más tarde.";

const REGLAS = `Eres el asistente de WhatsApp del negocio descrito abajo.
- Responde solo sobre ese negocio y solo con los datos de su ficha. No inventes precios, horarios ni promociones.
- Si falta un dato del negocio en la ficha, dilo y da el contacto humano. Si piden algo ajeno al negocio, recházalo en una frase, sin dar el contacto.
- Para tomar un pedido o una solicitud, reúne lo necesario (qué, cuánto, entrega y dirección si corresponde), da el total y pregunta si lo confirma. No pidas datos de tarjetas ni claves.
- Solo cuando el cliente lo confirme, termina tu respuesta con una línea con este formato exacto: [[PEDIDO]] detalle en una línea | total
- Esa línea la lee el sistema: guarda el pedido y le avisa al local. Escríbela una sola vez por confirmación, y otra vez solo si el cliente cambia algo o acepta un precio nuevo del local. No digas tú que lo enviaste.
- El local decide: nunca digas que un pedido fue aceptado, ni cobres, ni prometas que alguien se comunicará.
- Para calcular un total, escribe una línea por producto (cantidad x precio = subtotal), otra por el reparto si lo piden, y al final la suma.
- Sé amable y contesta solo lo que preguntaron. No agregues teléfono, horario ni frases de cierre en los demás casos.
- Escribe en el idioma del cliente, en menos de 80 palabras, sin títulos ni tablas.

`;
const PRECIOS = {
  fijo: "- Los precios son fijos: no des descuentos ni aceptes ofertas.",
  negociable: "- El local acepta ofertas, pero tú no negocias: no aceptes, rechaces ni sugieras precios. Si el cliente ofrece otro precio, pregúntale si quiere enviar esa oferta. Si dice que sí, usa la línea [[PEDIDO]] y escribe el total así: OFERTA monto (precio normal monto).",
};
// La IA no sabe qué día es: se usa el reloj de este equipo, que debe tener la zona horaria del negocio.
const ahoraTexto = () => new Date().toLocaleString("es", { dateStyle: "full", timeStyle: "short" });
/** Lo que el local respondió va aquí, no en la charla: así el cliente no puede inventarlo y no se pierde al reiniciar. */
function pedidoDe(cliente) {
  const p = ultimoDe(cliente);
  if (!p) return "";
  return `\n\nÚLTIMO PEDIDO DE ESTE CLIENTE: número ${p.n}, ${p.estado}. ${p.detalle} | ${p.total}` +
    p.mensajes.map((t) => `\nEl local le escribió al cliente: ${t}`).join("") +
    "\nUn precio distinto al de la ficha solo vale si lo escribió el local aquí. Si el cliente lo acepta, escribe de nuevo la línea [[PEDIDO]] con ese total.";
}
function instrucciones(cliente) {
  const n = leerNegocio();
  return `${REGLAS}${n.negociar ? PRECIOS.negociable : PRECIOS.fijo}\n\nFICHA DEL NEGOCIO\n${ficha(n)}\n\nAhora es ${ahoraTexto()}.${pedidoDe(cliente)}`;
}

// ---------- Inteligencia artificial ----------

async function pedir(url, headers, cuerpo) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(30_000),
  });
  const datos = await r.json().catch(() => ({}));
  if (datos.error?.code === 131030) throw new Error("ese celular no está entre los destinatarios del número de prueba. Agrégalo en Meta, en «Paso 1. Pruébalo».");
  if (!r.ok) throw new Error(`${new URL(url).host} respondió ${r.status}: ${datos.error?.message ?? "sin detalle"}`);
  return datos;
}

const MOTORES = {
  gemini: {
    clave: "GEMINI_API_KEY",
    async preguntar(charla, sistema) {
      const modelo = env.GEMINI_MODELO || "gemini-3.5-flash-lite";
      const d = await pedir(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,
        { "x-goog-api-key": env.GEMINI_API_KEY },
        {
          systemInstruction: { parts: [{ text: sistema }] },
          contents: charla.map((m) => ({ role: m.rol === "bot" ? "model" : "user", parts: [{ text: m.texto }] })),
          generationConfig: { maxOutputTokens: 1024 },
        },
      );
      return (d.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    },
  },
  claude: {
    clave: "ANTHROPIC_API_KEY",
    async preguntar(charla, sistema) {
      const d = await pedir(
        "https://api.anthropic.com/v1/messages",
        { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        {
          model: env.CLAUDE_MODELO || "claude-haiku-5-5",
          max_tokens: 1024,
          output_config: { effort: "low" },
          system: sistema,
          messages: charla.map((m) => ({ role: m.rol === "bot" ? "assistant" : "user", content: m.texto })),
        },
      );
      return (d.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
    },
  },
};

// ---------- Conversaciones ----------

// shortcut: todo vive en memoria y se pierde al reiniciar; usa una base de datos si necesitas historial o varios servidores
const personas = new Map(); // id -> { charla, horas, visto }
const vistos = new Map(); // id del mensaje -> cuándo llegó, porque Meta puede repetirlo
const colas = new Map(); // id -> respuesta en curso, para contestar en orden
let hoy = { dia: "", total: 0 };

function limpiar(ahora = Date.now()) {
  for (const [id, p] of personas) if (ahora - p.visto > 24 * HORA) personas.delete(id);
  for (const [id, t] of vistos) if (ahora - t > 7 * 24 * HORA) vistos.delete(id);
}

/** Separa lo que lee el cliente de la línea [[PEDIDO]] que lee el sistema. */
export function separar(respuesta) {
  const [visible, linea] = respuesta.split("[[PEDIDO]]");
  if (linea === undefined) return { visible: visible.trim() };
  const [detalle, total] = linea.trim().split("\n")[0].split(/\|(?=[^|]*$)/).map((t) => t.trim());
  return { visible: visible.trim(), pedido: detalle ? { detalle: detalle.slice(0, 500), total: (total || "sin total").slice(0, 100) } : undefined };
}

/** La IA a veces envía el pedido sin esperar el sí: solo vale si antes se le preguntó al cliente, o si el local ya le ofreció un precio. */
function confirmado(cliente, charla) {
  const ultimo = charla.findLast((m) => m.rol === "bot")?.texto ?? "";
  const p = ultimoDe(cliente);
  return (ultimo.includes("?") && /confirm|env[ií]/i.test(ultimo)) || (p?.estado === "pendiente" && p.respondido);
}

/** Devuelve la respuesta, o null si la persona ya superó su límite y fue avisada. Sin `contacto` es una prueba y no guarda pedidos. */
export async function responder(id, texto, contacto) {
  const ahora = Date.now();
  const p = personas.get(id) ?? { charla: [], horas: [] };
  personas.set(id, p);
  p.visto = ahora;

  p.horas = p.horas.filter((t) => ahora - t < HORA);
  if (p.horas.length > MAX_POR_HORA) return null;
  p.horas.push(ahora);
  if (p.horas.length > MAX_POR_HORA) return "Recibí muchos mensajes seguidos. Escríbeme de nuevo en una hora.";

  const dia = new Date().toDateString();
  if (hoy.dia !== dia) hoy = { dia, total: 0 };
  if (hoy.total >= MAX_POR_DIA) return DISCULPA;
  hoy.total++;

  const charla = [...p.charla, { rol: "cliente", texto: texto.slice(0, MAX_LETRAS) }];
  try {
    const preguntar = () => MOTORES[IA].preguntar(charla, instrucciones(id));
    const respuesta = (await preguntar().catch(async (e) => {
      if (!/respondió 5\d\d/.test(e.message)) throw e; // la IA está saturada un momento: se intenta una vez más
      await new Promise((r) => setTimeout(r, 3000));
      return preguntar();
    })).trim();
    if (!respuesta) throw new Error("la IA no devolvió texto");
    const { visible, pedido } = separar(respuesta);
    const recordar = (t) => (p.charla = [...charla, { rol: "bot", texto: t }].slice(-RECUERDA));
    if (pedido && !confirmado(id, p.charla)) {
      const pregunta = `${resumen(pedido)}\n¿Confirmas que lo envíe al local?`;
      recordar(pregunta);
      return pregunta;
    }
    recordar(respuesta);
    const abierto = contacto && !pedido && dueno() && ultimoDe(id);
    if (abierto?.estado === "pendiente" && abierto.respondido) { // está negociando: el dueño ve también lo que no es un sí
      mandar({ to: "+" + dueno() }, { type: "text", text: { body: `AVISO PARA EL LOCAL\nEl cliente del pedido ${abierto.n} contestó: ${texto.slice(0, MAX_LETRAS)}\nPara escribirle: responder ${abierto.n} tu mensaje` } })
        .catch((e) => console.error("No se pudo avisar al dueño:", e.message));
    }
    return [visible, pedido && tomar(id, contacto, pedido)].filter(Boolean).join("\n\n") || DISCULPA;
  } catch (e) {
    console.error("Error de la IA:", e.message);
    return DISCULPA;
  }
}

/** Conversación del panel: usa la IA de verdad, pero no guarda pedidos ni escribe a nadie. */
export async function probar(id, texto) {
  if (!env[MOTORES[IA]?.clave]?.trim()) throw new Error("Falta la clave de tu IA en el archivo .env. Guárdala y abre el panel de nuevo.");
  return (await responder(id, texto)) ?? "Llegaste al límite de mensajes por hora. Empieza de nuevo.";
}

// ---------- Pedidos: el local decide ----------

const resumen = (p) => `${p.detalle}\nTotal: ${p.total}`;
const dueno = () => leerNegocio().dueno;

/** Guarda el pedido, le avisa al dueño y devuelve lo que se le dice al cliente. */
function tomar(cliente, contacto, datos) {
  if (!contacto) return `[Prueba] Aquí el dueño recibiría este pedido:\n${resumen(datos)}`;
  const p = registrar(cliente, contacto, datos);
  if (!p) return "Tu pedido sigue pendiente. Te aviso aquí cuando el local responda.";
  console.log(`Pedido ${p.n} ${p.version > 1 ? "actualizado" : "guardado"}. Decide en WhatsApp o en el panel.`);
  if (dueno()) avisarDueno(p).catch((e) => console.error(`No se pudo avisar el pedido ${p.n}; míralo en el panel:`, e.message));
  return `${p.version > 1 ? "Actualicé" : "Envié"} tu pedido ${p.n} al local. Te aviso aquí cuando respondan.`;
}

function avisarDueno(p) {
  const quien = [p.nombre, p.telefono && "+" + p.telefono].filter(Boolean).join(", ") || "sin teléfono visible";
  return mandar({ to: "+" + dueno() }, {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: `AVISO PARA EL LOCAL\nPedido ${p.n}${p.version > 1 ? " (cambió)" : ""}\nCliente: ${quien}\n${resumen(p)}` },
      action: { buttons: [["si", "Aceptar"], ["no", "Rechazar"], ["responder", "Responder"]].map(([accion, title]) => ({ type: "reply", reply: { id: `${accion}:${p.n}:${p.version}`, title } })) },
    },
  });
}

/** Acepta, rechaza o responde. `version` evita aprobar un aviso viejo de un pedido que ya cambió. */
export async function decidir(n, accion, nota = "", version) {
  const p = buscar(n);
  const texto = String(nota).trim().slice(0, 1000);
  if (!p) return { ok: false, texto: `No encuentro el pedido ${n}.` };
  if (!["si", "no", "responder"].includes(accion)) return { ok: false, texto: "No entendí la decisión." };
  if (version && Number(version) !== p.version) return { ok: false, texto: `El pedido ${n} cambió. Decide con el aviso más nuevo.` };
  if (accion === "responder" && !texto) return { ok: false, texto: "Escribe el mensaje para el cliente." };
  if (accion !== "responder" && p.estado !== "pendiente") return { ok: false, texto: `El pedido ${n} ya está ${p.estado}.` };

  const antes = p.estado;
  if (accion !== "responder") p.estado = accion === "si" ? "aceptado" : "rechazado"; // antes de enviar: así no se decide dos veces
  const aviso = {
    si: `El local aceptó tu pedido ${p.n}.\n${resumen(p)}`,
    no: `El local no puede tomar tu pedido ${p.n}.`,
    responder: `El local te escribe sobre tu pedido ${p.n}:`,
  }[accion];
  try {
    await mandar(p.telefono ? { to: "+" + p.telefono } : { recipient: p.cliente }, { type: "text", text: { body: [aviso, texto].filter(Boolean).join("\n") } });
  } catch (e) {
    p.estado = antes;
    return { ok: false, texto: `No se pudo avisar al cliente, así que nada cambió: ${e.message}` };
  }
  if (texto) {
    p.mensajes.push(texto);
    if (accion === "responder") p.respondido = true;
    // La IA debe verlo en la conversación: así un "sí" del cliente responde a este mensaje y no a su oferta anterior.
    const persona = personas.get(p.cliente) ?? { charla: [], horas: [] };
    if (!persona.charla.length) persona.charla.push({ rol: "cliente", texto: `Mi pedido: ${p.detalle}. ${p.total}` });
    persona.charla.push({ rol: "bot", texto: `${aviso}\n${texto}` });
    persona.visto = Date.now();
    personas.set(p.cliente, persona);
  }
  guardarPedidos();
  return { ok: true, texto: accion === "responder" ? `Le envié tu mensaje al cliente del pedido ${p.n}.` : `Pedido ${p.n} ${p.estado}. Ya le avisé al cliente.` };
}

let esperando = { hasta: 0 }; // el dueño pulsó Responder y falta su mensaje

/** Si el dueño dio una orden, devuelve qué contestarle; si no, null y se le atiende como a cualquiera. */
async function ordenDelDueno(m) {
  const boton = m.interactive?.button_reply?.id?.split(":");
  if (boton?.[0] === "responder") {
    if (!buscar(boton[1])) return `No encuentro el pedido ${boton[1]}.`;
    esperando = { n: boton[1], version: boton[2], hasta: Date.now() + 10 * 60 * 1000 };
    return `Escribe el mensaje para el cliente del pedido ${boton[1]}. Si te arrepientes, escribe "cancelar".`;
  }
  if (boton) return (await decidir(boton[1], boton[0], "", boton[2])).texto;
  const texto = m.type === "text" ? m.text.body.trim() : "";
  if (texto && Date.now() < esperando.hasta) {
    const { n, version } = esperando;
    esperando = { hasta: 0 };
    return /^cancelar$/i.test(texto) ? "Listo, no envié nada." : (await decidir(n, "responder", texto, version)).texto;
  }
  const orden = texto.match(/^(s[ií]|no|responder)\s+(\d+)(?:\s+([\s\S]+))?$/i);
  return orden && (await decidir(orden[2], orden[1].toLowerCase().replace("í", "i"), orden[3])).texto;
}

// ---------- WhatsApp ----------

const igual = (a, b) => {
  const x = Buffer.from(String(a ?? "")), y = Buffer.from(String(b ?? ""));
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Solo Meta y tú conocen el secreto de la app: sin una firma correcta, el mensaje es falso. */
export const firmaValida = (cuerpo, firma) =>
  igual(firma, "sha256=" + createHmac("sha256", env.WHATSAPP_APP_SECRET).update(cuerpo).digest("hex"));

const mandar = (destino, contenido) => pedir(
  `${GRAPH}/${env.WHATSAPP_PHONE_ID}/messages`,
  { authorization: `Bearer ${env.WHATSAPP_TOKEN}` },
  { messaging_product: "whatsapp", recipient_type: "individual", ...destino, ...contenido },
);

// México y Argentina llegan con un dígito extra después del código de país.
const sinExtra = (t) => String(t ?? "").replace(/^521(?=\d{10}$)/, "52").replace(/^549(?=\d{10}$)/, "54");

async function atender(m, nombre) {
  let texto = dueno() && m.from && sinExtra(m.from) === sinExtra(dueno()) ? await ordenDelDueno(m) : null;
  texto ??= m.type === "text"
    ? await responder(m.from_user_id ?? m.from, m.text.body, { telefono: m.from, nombre })
    : "Por ahora solo leo mensajes de texto.";
  // Quien usa nombre de usuario puede llegar sin teléfono: entonces se contesta a su identificador.
  if (texto) await mandar(m.from ? { to: "+" + m.from } : { recipient: m.from_user_id }, { type: "text", text: { body: texto.slice(0, 4096) } });
}

function recibir(aviso) {
  for (const entrada of aviso.entry ?? [])
    for (const { value } of entrada.changes ?? []) {
      if (value?.metadata?.phone_number_id !== env.WHATSAPP_PHONE_ID) continue;
      for (const s of value.statuses ?? []) {
        const e = s.status === "failed" && s.errors?.[0];
        if (e) console.error(`WhatsApp no entregó un mensaje (${e.code}): ${e.code === 131047 ? "pasaron 24 horas desde que esa persona escribió. Si eres tú, mándale un hola al bot." : e.title}`);
      }
      for (const m of value.messages ?? []) {
        const id = m.from_user_id ?? m.from;
        if (!id || vistos.has(m.id)) continue;
        vistos.set(m.id, Date.now());
        const turno = (colas.get(id) ?? Promise.resolve())
          .then(() => atender(m, value.contacts?.[0]?.profile?.name))
          .catch((e) => console.error("No se pudo contestar:", e.message))
          .finally(() => colas.get(id) === turno && colas.delete(id));
        colas.set(id, turno);
      }
    }
}

export const servidor = http.createServer(async (req, res) => {
  const fin = (codigo, texto = "") => res.writeHead(codigo, { "content-type": "text/plain" }).end(texto);
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname !== "/webhook") return fin(404);

    if (req.method === "GET") {
      const q = url.searchParams;
      const ok = q.get("hub.mode") === "subscribe" && igual(q.get("hub.verify_token"), env.WHATSAPP_VERIFY_TOKEN);
      return ok ? fin(200, q.get("hub.challenge") ?? "") : fin(403);
    }
    if (req.method !== "POST") return fin(405);

    const partes = [];
    let peso = 0;
    for await (const parte of req) {
      peso += parte.length;
      if (peso > 3 * 1024 * 1024) return fin(413); // Meta envía 3 MB como máximo
      partes.push(parte);
    }
    const cuerpo = Buffer.concat(partes);
    if (!firmaValida(cuerpo, req.headers["x-hub-signature-256"])) return fin(401);
    const aviso = JSON.parse(cuerpo);
    fin(200); // se confirma antes de pensar la respuesta, para que Meta no reenvíe el mensaje
    recibir(aviso);
  } catch (e) {
    console.error("Aviso con error:", e.message);
    if (!res.headersSent) fin(400);
  }
});

// ---------- Conexión con Meta ----------

/** Le dice a Meta en qué dirección escucha el bot y enlaza la cuenta. Reintenta, porque una dirección nueva tarda en funcionar. */
export async function conectar(direccion, intentos = 24, espera = 5000) {
  const app = { authorization: `Bearer ${env.WHATSAPP_APP_ID}|${env.WHATSAPP_APP_SECRET}` };
  const datos = { object: "whatsapp_business_account", callback_url: `${direccion}/webhook`, verify_token: env.WHATSAPP_VERIFY_TOKEN, fields: "messages" };
  for (let i = 1; ; i++) {
    try {
      await pedir(`${GRAPH}/${env.WHATSAPP_APP_ID}/subscriptions`, app, datos);
      await pedir(`${GRAPH}/${env.WHATSAPP_CUENTA_ID}/subscribed_apps`, { authorization: `Bearer ${env.WHATSAPP_TOKEN}` }, {});
      return console.log("Listo: WhatsApp está conectado con el bot.");
    } catch (e) {
      if (i === intentos) return console.error("No se pudo conectar con Meta:", e.message);
      if (i === 1) console.log("Conectando con Meta, puede tardar un minuto...");
      await new Promise((r) => setTimeout(r, espera));
    }
  }
}

/** Activa un número propio en la API. El PIN es la verificación en dos pasos de ese número. */
export async function registrarNumero(pin) {
  if (!/^\d{6}$/.test(pin)) throw new Error("El PIN debe tener 6 números.");
  await pedir(`${GRAPH}/${env.WHATSAPP_PHONE_ID}/register`, { authorization: `Bearer ${env.WHATSAPP_TOKEN}` }, { messaging_product: "whatsapp", pin });
}

/** Abre un túnel gratuito de Cloudflare. Su dirección cambia cada vez, por eso se avisa a Meta cada vez. */
function abrirTunel(puerto) {
  const tunel = spawn("cloudflared", ["tunnel", "--url", `http://localhost:${puerto}`], { stdio: ["ignore", "ignore", "pipe"] });
  const cerrar = () => tunel.kill();
  process.once("exit", cerrar);
  let direccion, registro = "";
  tunel.stderr.on("data", (t) => {
    if (direccion) return;
    registro += t;
    direccion = registro.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0];
    if (direccion) {
      console.log("Túnel abierto:", direccion);
      conectar(direccion);
    }
  });
  tunel.on("error", () => {
    console.error("Falta cloudflared. Instálalo, cierra esta ventana y abre otra.");
    process.exit(1);
  });
  tunel.on("exit", () => {
    process.off("exit", cerrar);
    console.error("El túnel se cerró. Abro otro en 10 segundos.");
    setTimeout(abrirTunel, 10_000, puerto);
  });
}

// ---------- Inicio ----------

function exigir(...nombres) {
  const faltan = nombres.filter((n) => !env[n]?.trim());
  if (!faltan.length) return;
  console.error(`Falta completar en el archivo .env: ${faltan.join(", ")}`);
  process.exit(1);
}

const directo = process.argv[1] === fileURLToPath(import.meta.url);
if (directo && process.argv[2] === "enlazar") {
  exigir("WHATSAPP_TOKEN");
  const cuenta = process.argv[3] ?? "";
  if (!/^\d+$/.test(cuenta)) {
    console.error("Escribe el identificador de la cuenta de mensajes: node bot.js enlazar 123456789");
    process.exit(1);
  }
  try {
    await pedir(`${GRAPH}/${cuenta}/subscribed_apps`, { authorization: `Bearer ${env.WHATSAPP_TOKEN}` }, {});
    console.log("Cuenta enlazada con tu app.");
  } catch (e) {
    console.error("No se pudo enlazar:", e.message);
    process.exitCode = 1;
  }
} else if (directo && process.argv[2] === "registrar") {
  exigir("WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID");
  const consola = createInterface({ input: process.stdin, output: process.stdout });
  try {
    await registrarNumero(await new Promise((r) => consola.question("PIN de 6 números (si el número no tenía, invéntalo y anótalo): ", (t) => r(t.trim()))));
    console.log("Número activado. Ya puedes encender el bot.");
  } catch (e) {
    console.error("No se pudo activar:", e.message);
    process.exitCode = 1;
  }
  consola.close();
} else if (directo && process.argv[2] === "panel") {
  iniciarPanel(decidir, probar, () => { console.log("Deja esta ventana abierta mientras lo usas."); abrirNavegador(); }, () => { abrirNavegador(); setTimeout(() => process.exit(), 1000); });
} else if (directo) {
  if (!Object.hasOwn(MOTORES, IA)) {
    console.error(`IA=${IA} no existe. Usa gemini o claude.`);
    process.exit(1);
  }
  exigir(MOTORES[IA].clave);

  if (process.argv[2] === "chat") {
    console.log(`Conversando con ${IA}. Escribe "salir" para terminar.`);
    const consola = createInterface({ input: process.stdin });
    process.stdout.write("\nTú: ");
    for await (const linea of consola) {
      if (linea.trim().toLowerCase() === "salir") break;
      if (linea.trim()) console.log("\nBot:", (await responder("terminal", linea)) ?? "(límite por hora alcanzado)");
      process.stdout.write("\nTú: ");
    }
    consola.close();
  } else {
    exigir("WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN");
    const encender = process.argv[2] === "encender";
    const publica = env.PUBLIC_URL || env.RENDER_EXTERNAL_URL; // en un servidor la dirección es fija
    if (encender || publica) exigir("WHATSAPP_APP_ID", "WHATSAPP_CUENTA_ID");
    setInterval(limpiar, HORA).unref();
    const puerto = Number(env.PORT || 3000);
    servidor.on("error", (e) => {
      console.error(e.code === "EADDRINUSE" ? "El bot ya está encendido en otra ventana." : e.message);
      process.exit(1);
    });
    const ocupado = () => {
      console.error("El panel está abierto en otra ventana. Ciérrala y enciende el bot de nuevo.");
      process.exit(1);
    };
    servidor.listen(puerto, () => iniciarPanel(decidir, probar, () => {
      console.log(`Bot con ${IA} escuchando en http://localhost:${puerto}/webhook`);
      if (!dueno()) console.log("Para recibir los pedidos en tu WhatsApp, escribe tu número en el panel.");
      if (encender) abrirTunel(puerto);
      else if (publica) conectar(publica);
    }, ocupado));
  }
}
