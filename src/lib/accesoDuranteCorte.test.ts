import { describe, expect, it } from "vitest";
import { puedeContinuarLocalmente, verificacionRenovada } from "./accesoDuranteCorte";

const t = 1_000_000;
const vence = new Date(t + 43_200_000).toISOString();

describe("continuidad durante un corte", () => {
  it("requiere verificación previa del mismo token", () => {
    expect(puedeContinuarLocalmente(null, "token", t)).toBe(false);
    const verificacion = verificacionRenovada("token", "admin", vence, t);
    expect(puedeContinuarLocalmente(verificacion, "token", t + 1)).toBe(true);
    expect(puedeContinuarLocalmente(verificacion, "otro", t + 1)).toBe(false);
    expect(puedeContinuarLocalmente(verificacion, undefined, t + 1)).toBe(false);
  });

  it("respeta el plazo de inactividad y nunca supera el vencimiento del servidor", () => {
    const admin = verificacionRenovada("token", "admin", vence, t);
    expect(puedeContinuarLocalmente(admin, "token", t + 30 * 60_000 - 1)).toBe(true);
    expect(puedeContinuarLocalmente(admin, "token", t + 30 * 60_000)).toBe(false);
    const venceAntes = new Date(t + 1_000).toISOString();
    const dependiente = verificacionRenovada("token", "dependiente", venceAntes, t);
    expect(puedeContinuarLocalmente(dependiente, "token", t + 1_000)).toBe(false);
  });
});
