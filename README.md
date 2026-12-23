# Bot de WhatsApp con Gemini o Claude

Responde las consultas de tu negocio por WhatsApp. Tú pones tus claves, eliges la IA y escribes los datos de tu negocio en un archivo de texto. No usa librerías externas y se conecta por la API oficial de Meta.

> **Estado:** probado con Gemini y el número de prueba de WhatsApp. Con Claude, por ahora, solo con respuestas simuladas.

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

## 2. Pon tu negocio

Cambia `negocio.md` por tus datos: horario, precios, direcciones y contacto. El bot solo responde con lo que dice ahí. No escribas nada privado: un cliente podría lograr que el bot lo repita.

## 3. Conéctalo a WhatsApp

Meta cambia sus menús a menudo. Si algo no coincide, sigue su [guía oficial](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started).

1. En [Meta for Developers](https://developers.facebook.com/apps), crea una app con el caso de uso **Conectar con clientes a través de WhatsApp**.
2. En la configuración de la API, elige el número de prueba que presta Meta como remitente y agrega tu celular como destinatario. No conectes tu número personal.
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

## 5. Déjalo corriendo

**En tu PC (gratis):** `encender.bat` vuelve a encender el bot si se cae. Para que también arranque con Windows:

1. Pulsa **Windows + R**, escribe `shell:startup` y acepta.
2. Haz clic derecho en `encender.bat`, crea un acceso directo y muévelo a esa carpeta.
3. En la configuración de energía, evita que el equipo se suspenda.

La dirección del túnel cambia cada vez, pero el bot se la avisa solo a Meta. Cloudflare ofrece estos túneles para pruebas y no garantiza que estén siempre disponibles.

**En un servidor:** no depende de tu PC. Usa `node bot.js` como comando de inicio y pon los datos de `.env` como variables de entorno, más `TZ` con tu zona horaria (por ejemplo, `America/Santiago`). El bot toma el puerto de `PORT` y se conecta solo con Meta si `PUBLIC_URL` tiene su dirección pública con HTTPS; en [Render](https://render.com/docs/web-services) esa dirección se detecta sola. Todavía no lo hemos probado en Render. Su [plan gratuito](https://render.com/docs/free) se duerme tras 15 minutos sin mensajes, tarda cerca de un minuto en despertar y no se recomienda para uso real.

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
- `.env` está excluido de Git, para que no publiques tus claves por accidente.

## Qué no hace

No lee audios ni fotos, no guarda pedidos, no cobra y no avisa a una persona. Tampoco escribe primero a nadie.

## Si algo falla

| Lo que ves | Qué revisar |
|---|---|
| `Falta completar en el archivo .env` | El nombre del archivo (`.env`, no `.env.txt`) y los datos que indica |
| `respondió 429` | Se agotó el límite de tu IA; espera o revisa tu plan |
| `respondió 401` o `403` | La clave o el token no es válido, o ya venció |
| `Falta cloudflared` | Instálalo y abre una terminal nueva |
| `No se pudo conectar con Meta` | El identificador de la app, la clave secreta y el identificador de la cuenta |
| `El bot ya está encendido` | Hay otra ventana abierta; ciérrala |
| Dice **Listo**, pero no contesta | Que la app esté publicada, que el token no haya vencido y que `WHATSAPP_PHONE_ID` sea el correcto |

## Pruebas

```
node --test
```

No usan internet ni claves reales.

Hecho por [Bit a Bit Seguro](https://www.youtube.com/@bitabitseguro) con ayuda de Claude. Sin relación con Meta, Google ni Anthropic. Licencia MIT.
