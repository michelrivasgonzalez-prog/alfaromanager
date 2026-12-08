import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createHash, timingSafeEqual } from "node:crypto";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { telegramMessage } from "../_shared/telegram-message.mjs";

const responder = (status: number, body: unknown) => Response.json(body, {
  status, headers: { ...corsHeaders, "cache-control": "no-store" },
});

Deno.serve(async (req) => {
  // Managed daily callbacks and dedicated database wake-ups are both private.
  const cronAuth = authenticateCronRequest(req);
  const secret = Deno.env.get("ALFARO_TELEGRAM_CLOUD_SECRET");
  const provided = req.headers.get("x-alfaro-dispatch") ?? "";
  const digest = (s: string) => createHash("sha256").update(s).digest();
  if (cronAuth !== null && (!secret || !timingSafeEqual(digest(provided), digest(secret)))) {
    return responder(401, { error: "No autorizado" });
  }
  if (req.method !== "POST") return responder(405, { error: "Método no permitido" });
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const url = Deno.env.get("SUPABASE_URL");
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN")?.trim();
  const chat = Deno.env.get("TELEGRAM_CHAT_ID")?.trim();
  if (!key || !url || !secret || !token || !chat || !/^-[0-9]+$/.test(chat)) {
    return responder(503, { error: "Telegram sin configurar" });
  }
  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || Array.isArray(body) || typeof body !== "object" ||
      Object.keys(body).some((k) => !["action", "source"].includes(k)) ||
      (body.action !== undefined && !["health", "bootstrap", "dispatch", "summary"].includes(String(body.action))) ||
      (body.source !== undefined && !["database", "daily", "verification"].includes(String(body.source)))) {
      return responder(400, { error: "Solicitud no válida" });
    }
  } catch { return responder(400, { error: "Solicitud no válida" }); }
  if (body.action === "health") return responder(200, { configured: true, worker: "cloud" });
  const db = createClient(url, key, { auth: { persistSession: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) } });
  try {
    if (body.action === "bootstrap") {
      const { error } = await db.rpc("alfaro_telegram_cloud_configurar", { p_secreto: secret, p_url: `${url}/functions/v1/alfaro-telegram-dispatch` });
      return responder(error ? 500 : 200, { configured: !error, worker: "cloud" });
    }
    if (body.action === "summary") {
      const { error } = await db.rpc("alfaro_telegram_cloud_resumen");
      if (error) return responder(500, { error: "No se pudo preparar el resumen" });
    }
    let enviados = 0;
    let fallidos = 0;
    const started = Date.now();
    while (enviados < 8 && Date.now() - started < 45000) {
      const { data, error } = await db.rpc("alfaro_telegram_tomar");
      if (error) return responder(500, { error: "No se pudo reclamar la cola", enviados, fallidos });
      const aviso = data?.[0];
      if (!aviso) break;
      let envioId: number | null = null;
      let fallo = "red";
      let espera = Math.min(3600, 60 * 2 ** aviso.intentos);
      try {
        const telegram = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: chat, ...telegramMessage(aviso) }),
          signal: AbortSignal.timeout(7000), redirect: "error",
        });
        fallo = `telegram_${telegram.status}`;
        const result = await telegram.json();
        if (telegram.ok && result.ok === true && Number.isSafeInteger(result.result?.message_id)) envioId = result.result.message_id;
        if (telegram.status === 429 && Number.isSafeInteger(result.parameters?.retry_after)) espera = Math.max(espera, result.parameters.retry_after);
      } catch { /* Never log transport errors: they may contain bot credentials. */ }
      const { data: saved, error: saveError } = await db.rpc("alfaro_telegram_cloud_resultado", {
        p_evento: aviso.evento, p_intento: aviso.intentos, p_envio_id: envioId, p_espera: espera, p_fallo: fallo,
      });
      if (saveError || !saved) return responder(500, { error: "Resultado no registrado; requiere revisión", enviados, fallidos });
      if (envioId === null) { fallidos++; break; }
      enviados++;
    }
    if (fallidos === 0) {
      const { error } = await db.rpc("alfaro_telegram_cloud_continuar");
      if (error) return responder(500, { error: "Continuación no programada; GitHub conserva el respaldo", enviados, fallidos });
    }
    console.log(JSON.stringify({ worker: "cloud", source: body.source ?? "internal", enviados, fallidos }));
    return responder(200, { worker: "cloud", enviados, fallidos });
  } catch { return responder(500, { error: "Despacho interrumpido; la cola se conserva" }); }
});
