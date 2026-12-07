const supabase = "https://ydrmzyddlpsaojzekgmv.supabase.co";
const publishableKey = "sb_publishable_4K4YgbkLl70I04g_by_-QQ_9To7Q9J-";
const secret = process.env.ALFARO_DISPATCH_SECRET?.trim();
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const chat = process.env.TELEGRAM_CHAT_ID?.trim();
const titles = {
  entrega: "Entrega de efectivo registrada",
  diferencia: "Diferencia en una entrega de efectivo",
  relevo: "Relevo completado",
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

async function send(event) {
  const point = event.punto === "Mipyme" ? "MiPyME" : "Cafetería";
  let delay = Math.min(3600, 60 * 2 ** event.intentos);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chat,
        text: event.evento === "prueba-manual-telegram-001"
          ? "AlFaroCafé Manager · Aviso automático de prueba."
          : `AlFaroCafé Manager · ${point}\n${titles[event.tipo]}. Consulta la app para ver los detalles.`,
      }),
      signal: AbortSignal.timeout(7000),
      redirect: "error",
    });
    const result = await response.json();
    if (response.ok && result.ok === true && Number.isSafeInteger(result.result?.message_id)) {
      return { messageId: result.result.message_id, delay };
    }
    if (response.status === 429 && Number.isSafeInteger(result.parameters?.retry_after)) {
      delay = Math.max(delay, result.parameters.retry_after);
    }
    console.error(`Telegram devolvió HTTP ${response.status}`);
  } catch {
    console.error("Falló la conexión con Telegram");
  }
  return { messageId: null, delay };
}

async function run() {
  if (!secret || secret.length < 40 || !token || !chat || !/^-[0-9]+$/.test(chat)) {
    throw new Error("Configura ALFARO_DISPATCH_SECRET, TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en GitHub Actions.");
  }
  let sent = 0;
  for (let index = 0; index < 8; index++) {
    const [event] = await rpc("alfaro_telegram_tomar_actions");
    if (!event) break;
    const { messageId, delay } = await send(event);
    const saved = await rpc("alfaro_telegram_resultado_actions", {
      p_evento: event.evento, p_intento: event.intentos, p_envio_id: messageId, p_espera: delay,
    });
    if (!saved) throw new Error("No se pudo registrar el resultado del envío");
    if (messageId === null) throw new Error("El aviso quedó pendiente de reintento");
    sent++;
  }
  console.log(`Avisos enviados: ${sent}`);
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
