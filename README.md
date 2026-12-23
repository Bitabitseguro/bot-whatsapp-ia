# Bot de WhatsApp con Gemini o Claude

Responde las consultas de tu negocio por WhatsApp. Tú pones tus claves, eliges la IA y diseñas tu negocio en un panel. El bot toma los pedidos y **tú decides**: aceptas, rechazas o le escribes al cliente desde tu WhatsApp. No usa librerías externas y se conecta por la API oficial de Meta.

> **¿Quieres que le escriba cualquier persona?** Recién instalado, el bot solo contesta a los celulares que agregues en Meta. Para abrirlo a todo el público sigue el [paso 6](#6-ábrelo-a-todo-el-público).

> **Estado:** con Gemini y el número de prueba de WhatsApp probamos las respuestas, el aviso de pedidos y los botones Aceptar y Responder. El aviso con el precio ya negociado está probado con Gemini real y WhatsApp simulado. Con Claude, por ahora, solo hay respuestas simuladas.

## 1. Pruébalo en la terminal

Necesitas [Node.js](https://nodejs.org) 22 o superior. En Windows se instala con `winget install OpenJS.NodeJS.LTS`; después abre una terminal nueva.

1. Descarga el proyecto: botón verde **Code** y luego **Download ZIP**. Descomprímelo, entra en la carpeta, haz clic derecho y elige **Abrir en Terminal**.
2. Crea tu archivo de claves y ábrelo:

```
copy .env.example .env
notepad .env
```

3. Elige `IA=gemini` o `IA=claude`, pega **solo** la clave de esa IA y guarda.
4. Conversa con el bot:

```
node bot.js chat
```

En Mac o Linux, usa `cp` en vez de `copy` y tu editor en vez de `notepad`.

| | Gemini | Claude |
|---|---|---|
| Dónde se crea la clave | [Google AI Studio](https://aistudio.google.com/apikey) | [Claude Console](https://platform.claude.com) |
| Costo | Nivel gratuito con límite diario | Carga mínima de 5 USD, aparte del plan Pro |
| Modelo que usa | `gemini-3.5-flash-lite` | `claude-haiku-5-5` |

Para usar otro modelo, agrega `GEMINI_MODELO=` o `CLAUDE_MODELO=` en `.env`.

## 2. Diseña tu negocio

Abre `panel.bat` con doble clic (o `node bot.js panel`). Se abre una página en tu navegador:

1. Elige el tipo de negocio y completa horario, entrega y productos.
2. Decide si tus precios son fijos o si aceptas ofertas.
3. Escribe **tu WhatsApp** con el código de país: ahí te llegarán los pedidos.
4. Guarda y pruébalo en el chat de la derecha, como si fueras un cliente.

El panel solo se abre desde tu PC. Los datos quedan en `negocio.json`. No escribas nada privado en los campos: un cliente podría lograr que el bot lo repita. Tu WhatsApp es la excepción, porque la IA no lo recibe.

## 3. Conéctalo a WhatsApp

Meta cambia sus menús a menudo. Si algo no coincide, sigue su [guía oficial](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started).

1. En [Meta for Developers](https://developers.facebook.com/apps), crea una app con el caso de uso **Conectar con clientes a través de WhatsApp**.
2. En la configuración de la API, elige el número de prueba que presta Meta como remitente y agrega tu celular como destinatario. Ese número de prueba solo le escribe a los celulares que agregues ahí. No conectes tu número personal.
3. Completa en `.env`:

| Dato | Dónde está |
|---|---|
| `WHATSAPP_TOKEN` | **Casos de uso**, **Personalizar**, **Paso 1. Pruébalo**: botón **Generar token**. Vence en pocas horas: mira el paso 4 |
| `WHATSAPP_PHONE_ID` | Ahí mismo: *Phone Number ID*. No es el teléfono |
| `WHATSAPP_CUENTA_ID` | Ahí mismo: *Identificador de la cuenta de mensajes* |
| `WHATSAPP_APP_ID` | Configuración de la app, **Básica**: identificador de la app |
| `WHATSAPP_APP_SECRET` | Ahí mismo: clave secreta. Permite descartar mensajes falsos |
| `WHATSAPP_VERIFY_TOKEN` | Una palabra larga que inventas tú |

4. Para dejarlo encendido necesitas un token que dure. En la [configuración del negocio](https://business.facebook.com/settings), entra en **Usuarios del sistema**, crea uno, asígnale la app y la cuenta de WhatsApp con control total, y genera un token con los permisos `business_management`, `whatsapp_business_messaging` y `whatsapp_business_management`. La guía de Meta usa una duración de 60 días: anota la fecha para renovarlo. [Guía de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens).
5. En **Publicar**, publica la app. Mientras esté sin publicar, Meta no entrega mensajes reales, ni siquiera los tuyos. Te pedirá la dirección de una política de privacidad: escribe la tuya. `privacidad.html` es la de nuestra demostración y sirve de ejemplo.

## 4. Enciéndelo

Instala cloudflared, que le da a tu PC una dirección pública gratuita, y abre una terminal nueva:

```
winget install Cloudflare.cloudflared
```

En Windows, abre `encender.bat` con doble clic. En cualquier sistema:

```
node bot.js encender
```

Ese comando enciende el bot, abre el túnel, le avisa la dirección a Meta y enlaza tu cuenta. Cuando diga **Listo: WhatsApp está conectado con el bot**, escríbele al número desde tu celular.

## 5. Decide los pedidos

Los clientes le escriben al número del bot, que no está en ningún celular. Cuando uno confirma su pedido, te llega un aviso a **tu** WhatsApp con tres botones:

| Botón | Qué pasa |
|---|---|
| **Aceptar** | El cliente recibe que su pedido fue aceptado, con el detalle y el total |
| **Rechazar** | El cliente recibe que no pueden tomarlo |
| **Responder** | Escribes lo que quieras y el bot se lo envía. Sirve para preguntar o para negociar: «te lo dejo en 25.000» |

Si el cliente acepta tu precio, te llega el pedido actualizado para que lo apruebes. También puedes escribir `sí 12`, `no 12 no queda stock` o `responder 12 ¿a qué hora pasas?`.

- **Mándale un «hola» al bot al abrir.** WhatsApp solo permite avisarte hasta 24 horas después de tu último mensaje.
- **Si un aviso no llega, el pedido no se pierde.** Todos quedan en `pedidos.json` y se ven y deciden en el panel, en <http://localhost:3001>, mientras el bot está encendido.
- **El bot nunca acepta por ti**, ni un pedido ni una oferta.

## 6. Ábrelo a todo el público

El número de prueba solo contesta a los celulares que agregaste en Meta. Para que le escriba cualquiera necesitas **un número propio**:

1. Consigue un número que reciba SMS o llamadas y que **no esté en uso en WhatsApp**. Si lo está, hay que borrar antes esa cuenta: no uses tu número personal.
2. Agrégalo en [WhatsApp Manager](https://business.facebook.com/wa/manage/phone-numbers/), en **Herramientas de la cuenta**, **Números de teléfono**. Elige el nombre que verán tus clientes y confirma el código que te llegue.
3. Cambia en `.env` el `WHATSAPP_PHONE_ID` por el identificador del número nuevo. Si quedó en otra cuenta de WhatsApp, cambia también `WHATSAPP_CUENTA_ID`. Usa el token de larga duración del paso 3.
4. Actívalo una sola vez. Te pedirá un PIN de 6 números: anótalo.

```
node bot.js registrar
```

5. Agrega un método de pago en Meta. Los [primeros 1.000 mensajes de servicio del mes](https://developers.facebook.com/docs/whatsapp/pricing) son gratis; sin método de pago, después de esos el bot deja de contestar.
6. Pasa tu IA al nivel de pago, publica tu política de privacidad y enciende el bot.

Comparte el número con un enlace `https://wa.me/` seguido del número con código de país, sin signos. Este paso sale de la [guía de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/registration); todavía no lo hemos probado con un número propio.

## 7. Déjalo corriendo

**En tu PC (gratis):** `encender.bat` vuelve a encender el bot si se cae. Para que también arranque con Windows:

1. Pulsa **Windows + R**, escribe `shell:startup` y acepta.
2. Haz clic derecho en `encender.bat`, crea un acceso directo y muévelo a esa carpeta.
3. En la configuración de energía, evita que el equipo se suspenda.

La dirección del túnel cambia cada vez, pero el bot se la avisa solo a Meta. Cloudflare ofrece estos túneles para pruebas y no garantiza que estén siempre disponibles.

**En un servidor:** no depende de tu PC. Usa `node bot.js` como comando de inicio y pon los datos de `.env` como variables de entorno, más `TZ` con tu zona horaria (por ejemplo, `America/Santiago`). El bot toma el puerto de `PORT` y se conecta solo con Meta si `PUBLIC_URL` tiene su dirección pública con HTTPS; en [Render](https://render.com/docs/web-services) esa dirección se detecta sola. Los pedidos y el negocio se guardan en la carpeta que indiques en `CARPETA_DATOS`: usa un disco que no se borre y copia ahí tu `negocio.json`. El panel no se abre desde internet, así que en un servidor decides por WhatsApp. Todavía no lo hemos probado en Render. Su [plan gratuito](https://render.com/docs/free) se duerme tras 15 minutos sin mensajes, tarda cerca de un minuto en despertar y no se recomienda para uso real.

**Si prefieres hacerlo a mano:** enciende el bot con `node bot.js`, escribe en el webhook de Meta tu dirección terminada en `/webhook` y tu palabra inventada, suscríbete a **messages** y enlaza la cuenta con `node bot.js enlazar 123456789`.

## Antes de usarlo con clientes

- **Gemini gratis es para practicar.** Google puede usar esos mensajes y una persona puede leerlos, así que [pide no enviar datos personales](https://ai.google.dev/gemini-api/terms). Con clientes reales usa el nivel de pago, que además es obligatorio si atiendes a personas del Espacio Económico Europeo, Suiza o Reino Unido.
- **WhatsApp también cobra.** Cada número tiene [1.000 mensajes de servicio gratis al mes](https://developers.facebook.com/docs/whatsapp/pricing).
- **Solo para tu negocio.** Meta [no permite](https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform) ofrecer un asistente de IA general como función principal.
- **Avisa que es un bot** y que los mensajes los procesa una IA. Revisa la ley de datos personales de tu país.
- **La IA se equivoca, también al sumar.** En una prueba dio un total sin el reparto. Desde que escribe la cuenta línea por línea acertó seis de seis, pero una persona debe confirmar cada pedido. No la uses para temas médicos ni legales.
- **Revisa la hora.** El bot usa la fecha y la zona horaria del equipo donde funciona.

## Qué hace para cuidarte

- Descarta mensajes que no vengan firmados por Meta.
- Limita a 20 mensajes por hora por persona y a 200 respuestas al día en total (`MAX_RESPUESTAS_DIA`).
- No escribe las conversaciones en ningún archivo: las guarda en memoria y las borra tras un día sin actividad o al reiniciar.
- Los pedidos sí se guardan en `pedidos.json`, con el nombre y el teléfono del cliente. No se borran solos: elimina los que ya no necesites, con el bot apagado.
- `.env`, `negocio.json` y `pedidos.json` están excluidos de Git, para que no publiques claves ni datos de clientes por accidente.

## Qué no hace

No lee audios ni fotos, no cobra, no lleva inventario ni agenda horas. Tampoco escribe primero a un cliente que no haya escrito.

## Si algo falla

| Lo que ves | Qué revisar |
|---|---|
| `Falta completar en el archivo .env` | El nombre del archivo (`.env`, no `.env.txt`) y los datos que indica |
| `respondió 429` | Se agotó el límite de tu IA; espera o revisa tu plan |
| `respondió 401` o `403` | La clave o el token no es válido, o ya venció |
| `Falta cloudflared` | Instálalo y abre una terminal nueva |
| `No se pudo conectar con Meta` | El identificador de la app, la clave secreta y el identificador de la cuenta |
| `WhatsApp no entregó un mensaje (131047)` | Pasaron 24 horas desde que esa persona escribió. Si eres tú, mándale un «hola» al bot |
| `El panel está abierto en otra ventana` | Cierra la ventana de `panel.bat`. Con el bot encendido, el panel ya está disponible |
| `El bot ya está encendido` | Hay otra ventana abierta; ciérrala |
| Dice **Listo**, pero no contesta | Que la app esté publicada, que el token no haya vencido y que `WHATSAPP_PHONE_ID` sea el correcto |

## Pruebas

```
node --test
```

No usan internet ni claves reales.

Hecho por [Bit a Bit Seguro](https://www.youtube.com/@bitabitseguro) con ayuda de Claude. Sin relación con Meta, Google ni Anthropic. Licencia MIT.
