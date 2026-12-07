import { describe, expect, it } from "vitest";
import { mensajeErrorAcceso } from "./mensajesAcceso";

describe("mensajes de acceso", () => {
  it("distingue falta de conexión y PIN incorrecto", () => {
    expect(mensajeErrorAcceso(new Error("fetch failed"), false)).toContain("No tienes conexión");
    expect(mensajeErrorAcceso(new Error("PIN incorrecto"), true)).toContain("El PIN no es correcto");
  });

  it("explica cuándo hay que esperar", () => {
    expect(mensajeErrorAcceso(new Error("Demasiados intentos. Espera cinco minutos."), true))
      .toContain("Espera unos minutos");
  });

  it("no muestra detalles del servidor", () => {
    expect(mensajeErrorAcceso(new Error("PGRST202: public.alfaro_iniciar_sesion"), true))
      .not.toMatch(/PGRST|alfaro_iniciar_sesion/);
  });
});
