export const IMMEDIATE_TEST_EVENT = "prueba:cloud-inmediato:20261208";
const app = new URL("https://alfaromanager.lovable.app");
const titles = {
  entrega: "Entrega de efectivo registrada", diferencia: "Diferencia en una entrega de efectivo",
  relevo: "Relevo completado", cxc: "Cuentas por Cobrar", fondo: "Caja de Sobrantes",
  precuadre: "Precuadre de Dependiente", stock: "Alerta de Inventario",
  cuadre: "Cuadre Oficial", administracion: "Administración", resumen: "Resumen diario",
};
const escapeHtml = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function telegramMessage(event) {
  if (event.evento === IMMEDIATE_TEST_EVENT) return { text: "Prueba de aviso inmediato de AlFaroCafé" };
  if (event.evento === "prueba-manual-telegram-001") return { text: "AlFaroCafé Manager · Aviso automático de prueba." };
  const point = event.punto === "Mipyme" ? "MiPyME" : event.punto;
  const header = ["☕ <b>AlFaroCafé Manager</b>", point ? escapeHtml(point) : null].filter(Boolean).join(" · ");
  let destination;
  try { destination = new URL(event.destino || "/", app); } catch { destination = app; }
  const url = destination.origin === app.origin && !destination.username && !destination.password ? destination.href : app.href;
  return {
    text: [header, `<b>${escapeHtml(event.titulo || titles[event.tipo] || "Aviso de AlFaroCafé")}</b>`,
      event.detalle ? `\n${escapeHtml(event.detalle)}` : null].filter(Boolean).join("\n"),
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: "Abrir en AlFaroCafé", url }]] },
  };
}