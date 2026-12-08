import { test } from "node:test";
import assert from "node:assert/strict";
import { telegramMessage, IMMEDIATE_TEST_EVENT } from "../supabase/functions/_shared/telegram-message.mjs";
test("un único fixture identificado no puede producir un mensaje económico", () => {
  assert.deepEqual(telegramMessage({ evento: IMMEDIATE_TEST_EVENT, detalle: "no usar", tipo: "resumen" }),
    { text: "Prueba de aviso inmediato de AlFaroCafé" });
});
test("los destinos externos nunca reciben el enlace del botón", () => {
  assert.equal(telegramMessage({ destino: "https://example.org", tipo: "resumen" }).reply_markup.inline_keyboard[0][0].url,
    "https://alfaromanager.lovable.app/");
});
test("enlaces internos del aviso siguen apuntando al registro", () => {
  assert.equal(telegramMessage({ destino: "/historial?cuadreId=fixture", tipo: "cuadre" }).reply_markup.inline_keyboard[0][0].url,
    "https://alfaromanager.lovable.app/historial?cuadreId=fixture");
});