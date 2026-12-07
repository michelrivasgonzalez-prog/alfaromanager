import { afterEach, expect, it, vi } from "vitest";
import {
  borradorCuadreProtegido, conservarCuadreParaCerrar, limpiarMarcaCierrePendiente,
  seleccionarCacheCuadre, useCuadreStore,
} from "./cuadreStore";

afterEach(async () => {
  vi.restoreAllMocks();
  await seleccionarCacheCuadre(null);
  localStorage.clear();
});

it("restaura el borrador modificado sin red en el mismo perfil y conserva la fecha", async () => {
  await seleccionarCacheCuadre("dueña");
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  useCuadreStore.getState().startCuadre("Cafetería");
  useCuadreStore.getState().updateCurrent({ fecha: "2026-12-02T12:00:00.000Z" });
  expect(conservarCuadreParaCerrar("Cafetería")).toBe(true);
  await seleccionarCacheCuadre("otro");
  expect(borradorCuadreProtegido("Cafetería")).toBe(false);
  await seleccionarCacheCuadre("dueña");
  expect(borradorCuadreProtegido("Cafetería")).toBe(true);
  const actual = useCuadreStore.getState().currents["Cafetería"]!;
  expect(actual.fecha).toBe("2026-12-02T12:00:00.000Z");
  limpiarMarcaCierrePendiente("Cafetería", actual.id);
  expect(borradorCuadreProtegido("Cafetería")).toBe(false);
});

it("no confirma el guardado cuando se perdió la escritura reciente", async () => {
  await seleccionarCacheCuadre("dueña");
  useCuadreStore.getState().startCuadre("Cafetería");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Cuota"); });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  useCuadreStore.getState().updateCurrent({ fecha: "2026-12-02T12:00:00.000Z" });
  expect(conservarCuadreParaCerrar("Cafetería")).toBe(false);
});
