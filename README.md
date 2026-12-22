# Bot de WhatsApp con Gemini o Claude

Responde las consultas de tu negocio por WhatsApp. Tú pones tus claves, eliges la IA y escribes los datos de tu negocio en un archivo de texto. No usa librerías externas y se conecta por la API oficial de Meta.

> **Estado:** probado con Gemini y el número de prueba de WhatsApp. Con Claude, por ahora, solo con respuestas simuladas.

## 1. Pruébalo en la terminal

Necesitas [Node.js](https://nodejs.org) 22 o superior.

1. Descarga el proyecto: botón verde **Code** y luego **Download ZIP**. Descomprímelo y abre una terminal en esa carpeta.
2. Copia `.env.example` y nombra la copia `.env`.
3. En `.env`, elige `IA=gemini` o `IA=claude` y pega **solo** la clave de esa IA.
4. Escribe:

```
node bot.js chat
```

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
2. En la configuración de la API, genera un token, y copia el token y el identificador del número (*Phone number ID*). Usa el número de prueba que ofrece Meta: no conectes tu número personal.
3. Copia la clave secreta de la app (*App Secret*), en la configuración básica.
4. Completa en `.env`:

| Dato | Qué es |
|---|---|
| `WHATSAPP_TOKEN` | El token. El temporal vence pronto; para uso continuo crea uno de usuario del sistema |
| `WHATSAPP_PHONE_ID` | El identificador del número, no el teléfono |
| `WHATSAPP_APP_SECRET` | La clave secreta: permite descartar mensajes falsos |
| `WHATSAPP_VERIFY_TOKEN` | Una palabra larga que inventas tú |

5. Inicia el bot con `node bot.js`.
6. Meta necesita una dirección pública con HTTPS. Para probar desde tu PC, instala [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) y, en otra terminal, escribe:

```
cloudflared tunnel --url http://localhost:3000
```

7. En la configuración del webhook de Meta, pon esa dirección terminada en `/webhook` y tu palabra inventada. Suscríbete a **messages**.
8. Publica la app. Mientras esté sin publicar, Meta no entrega mensajes reales, ni siquiera los tuyos. Te pedirá la dirección de una política de privacidad: escribe la tuya. `privacidad.html` es la de nuestra demostración y sirve de ejemplo.
9. Enlaza la cuenta con tu app, una sola vez. Si falta, el bot no recibe nada y Meta no muestra ningún error. Usa el *identificador de la cuenta de mensajes*, que está junto al del número:

```
node bot.js enlazar 123456789
```

10. Escríbele al número desde tu celular.

El bot funciona mientras tu PC y las dos terminales estén abiertos. Para tenerlo siempre encendido necesitas un servidor.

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
| Meta no verifica el webhook | Que el bot y el túnel estén abiertos, y que la palabra sea la misma |
| El bot no contesta | Que la app esté publicada, que hayas enlazado la cuenta (paso 9), que estés suscrito a **messages** y que `WHATSAPP_PHONE_ID` sea el correcto |

## Pruebas

```
node --test
```

No usan internet ni claves reales.

Hecho por [Bit a Bit Seguro](https://www.youtube.com/@bitabitseguro) con ayuda de Claude. Sin relación con Meta, Google ni Anthropic. Licencia MIT.
