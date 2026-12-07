import { createClient } from "npm:@supabase/supabase-js@2";

const titulos = {
  entrega: "Entrega de efectivo registrada",
  diferencia: "Diferencia en una entrega de efectivo",
  relevo: "Relevo completado",
};
type Aviso = { evento: string; tipo: keyof typeof titulos; punto: string; intentos: number };
const responder = (estado: number, body: unknown) => Response.json(body, {
  status: estado, headers: { "cache-control": "no-store" },
});

Deno.serve(async (req) => {
  if (req.method !== "POST") return responder(405, { error: "Método no permitido" });
  const clave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!clave || req.headers.get("authorization") !== `Bearer ${clave}`) {
    return responder(401, { error: "No autorizado" });
  }
  const url = Deno.env.get("SUPABASE_URL");
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chat = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!url || !token || !chat || !/^-[0-9]+$/.test(chat)) {
    return responder(503, { error: "Telegram sin configurar" });
  }

  const db = createClient(url, clave, { auth: { persistSession: false } });
  let enviados = 0;
  let fallidos = 0;
  for (let i = 0; i < 8; i++) {
    const { data, error } = await db.rpc("alfaro_telegram_tomar");
    if (error) return responder(500, { error: "No se pudo leer la cola", enviados, fallidos });
    const aviso = data?.[0] as Aviso | undefined;
    if (!aviso) break;

    let envioId: number | null = null;
    let fallo = "red";
    let espera = Math.min(3600, 60 * 2 ** aviso.intentos);
    try {
      const punto = aviso.punto === "Mipyme" ? "MiPyME" : "Cafetería";
      const telegram = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: `AlFaroCafé Manager · ${punto}\n${titulos[aviso.tipo]}. Consulta la app para ver los detalles.` }),
        signal: AbortSignal.timeout(7000),
        redirect: "error",
      });
      fallo = `telegram_${telegram.status}`;
      const resultado = await telegram.json();
      if (telegram.ok && resultado.ok && Number.isSafeInteger(resultado.result?.message_id)) {
        envioId = resultado.result.message_id;
      }
      if (telegram.status === 429 && Number.isSafeInteger(resultado.parameters?.retry_after)) {
        espera = Math.max(espera, resultado.parameters.retry_after);
      }
    } catch {
      // Los errores de transporte pueden incluir la URL que contiene el token.
    }

    const { error: errorGuardar } = await db.from("alfaro_telegram_cola").update({
      envio_id: envioId, fallo: envioId === null ? fallo : null,
      proximo: new Date(Date.now() + espera * 1000).toISOString(),
    }).eq("evento", aviso.evento).eq("intentos", aviso.intentos);
    if (errorGuardar) return responder(500, { error: "No se pudo registrar el resultado", enviados, fallidos });
    if (envioId === null) {
      fallidos++;
      break;
    }
    enviados++;
  }
  return responder(200, { enviados, fallidos });
});
