import dns from "node:dns";
import { request } from "node:https";

dns.setDefaultResultOrder("ipv4first");

const supabase = "https://ydrmzyddlpsaojzekgmv.supabase.co";
const publishableKey = "sb_publishable_4K4YgbkLl70I04g_by_-QQ_9To7Q9J-";
const secret = process.env.ALFARO_DISPATCH_SECRET?.trim();
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const chat = process.env.TELEGRAM_CHAT_ID?.trim();
const app = new URL("https://alfaromanager.lovable.app");

const titles = {
  entrega: "Entrega de efectivo registrada",
  diferencia: "Diferencia en una entrega de efectivo",
  relevo: "Relevo completado",
  cxc: "Cuentas por Cobrar",
  fondo: "Caja de Sobrantes",
  precuadre: "Precuadre de Dependiente",
  stock: "Alerta de Inventario",
};

async function rpc(name, args = {}) {
  const response = await fetch(`${supabase}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: publishableKey, "content-type": "application/json" },
    body: JSON.stringify({ ...args, p_secreto: secret }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`${name} devolvió HTTP ${response.status}`);
  return response.json();
}

const escapeHtml = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function message(event) {
  if (event.evento === "prueba-manual-telegram-001") {
    return { text: "AlFaroCafé Manager · Aviso automático de prueba." };
  }
  const point = event.punto === "Mipyme" ? "MiPyME" : event.punto;
  const header = ["☕ <b>AlFaroCafé Manager</b>", point ? escapeHtml(point) : null].filter(Boolean).join(" · ");
  const titulo = event.titulo || titles[event.tipo] || "Aviso de AlFaroCafé";
  
  const text = [
    header,
    `<b>${escapeHtml(titulo)}</b>`,
    event.detalle ? `\n${escapeHtml(event.detalle)}` : null
  ].filter(Boolean).join("\n");

  const destination = new URL(event.destino || "/", app);
  const url = destination.origin === app.origin ? destination.href : app.href;
  return {
    text,
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: "Abrir en AlFaroCafé", url }]] }
  };
}

const retryBeforeConnect = new Set(["EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "ECONNREFUSED"]);

function postTelegram(body) {
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: "api.telegram.org",
      path: `/bot${token}/sendMessage`,
      method: "POST",
      family: 4,
      headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) },
      signal: AbortSignal.timeout(7000),
    }, (res) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { raw += chunk; });
      res.once("error", reject);
      res.once("end", () => {
        try { resolve({ status: res.statusCode, result: JSON.parse(raw) }); }
        catch { reject(Object.assign(new Error("Respuesta no válida"), { code: "INVALID_RESPONSE" })); }
      });
    });
    req.once("error", reject);
    req.end(body);
  });
}

async function send(event) {
  let delay = Math.min(3600, 60 * 2 ** event.intentos);
  const body = JSON.stringify({ chat_id: chat, ...message(event) });
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { status, result } = await postTelegram(body);
      if (status === 200 && result.ok === true && Number.isSafeInteger(result.result?.message_id)) {
        return { messageId: result.result.message_id, delay };
      }
      if (status === 429 && Number.isSafeInteger(result.parameters?.retry_after)) {
        delay = Math.max(delay, result.parameters.retry_after);
      }
      console.error(`Telegram devolvió HTTP ${status}`);
      break;
    } catch (error) {
      const code = typeof error.code === "string" && /^[A-Z_0-9]{1,32}$/.test(error.code)
        ? error.code : "NETWORK_ERROR";
      console.error(`Telegram IPv4: ${code} (intento ${attempt})`);
      if (attempt === 2 || !retryBeforeConnect.has(code)) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  return { messageId: null, delay };
}

async function run() {
  if (!secret || secret.length < 40 || !token || !chat) {
    throw new Error("Faltan variables: ALFARO_DISPATCH_SECRET, TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID.");
  }
  let sent = 0;
  for (let index = 0; index < 8; index++) {
    const events = await rpc("alfaro_telegram_tomar_actions");
    const event = Array.isArray(events) ? events[0] : events;
    if (!event) break;

    const { messageId, delay } = await send(event);
    const saved = await rpc("alfaro_telegram_resultado_actions", {
      p_evento: event.evento,
      p_intento: event.intentos,
      p_envio_id: messageId,
      p_espera: delay,
    });
    if (!saved) throw new Error("No se pudo registrar el resultado del envío.");
    if (messageId === null) throw new Error("El aviso quedó pendiente de reintento.");
    sent++;
  }
  console.log(`Avisos enviados: ${sent}`);
}

run().catch((error) => {
  console.error("Error en despachador Telegram:", error.message);
  process.exitCode = 1;
});
