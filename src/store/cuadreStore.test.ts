import { describe, expect, it } from "vitest";
import { calcCuadre, esTurnoFondoSobrantes, newCuadre, useCuadreStore } from "./cuadreStore";

const turno = () => ({
  ...newCuadre("Cafetería", []),
  fecha: "2026-11-12T12:00:00Z",
  diasTrabajados: ["2026-11-10", "2026-11-11", "2026-11-12"],
  salarioBase: 1000,
  salarioDenominaciones: { "1000": 4, "100": 3 },
});

describe("Sobrantes en liquidaciones", () => {
  it("separa el sobrante, el salario calculado y el pago del turno nuevo", () => {
    const r = calcCuadre({ ...turno(), denominaciones: { "100": 10 } });
    expect(r).toMatchObject({ sobrante: 1000, propina: 0, salarioReal: 3000, salarioPagado: 4300 });
  });

  it("conserva el cálculo anterior en un cuadre histórico sin revisión", () => {
    const r = calcCuadre({ ...turno(), finalizado: true, denominaciones: { "100": 10 } });
    expect(r).toMatchObject({ propina: 1000, salarioReal: 4000, reclasificado: false });
  });

  it.each([
    [9970, { "1000": 4, "100": 3 }, 4300],
    [2155, { "1000": 5, "100": 7, "20": 4 }, 5780],
  ] as const)("separa la reclasificación de %i CUP del pago", (sobrante, denominaciones, pagado) => {
    const r = calcCuadre({
      ...turno(),
      finalizado: true,
      denominaciones: { "1": sobrante },
      salarioDenominaciones: denominaciones,
      sobranteGestion: {},
    });
    expect(r).toMatchObject({ sobrante, propina: 0, salarioPagado: pagado, reclasificado: true });
  });
});

describe("Reglas por punto de venta", () => {
  it("limita la caja a Cafetería desde el inicio del turno del 10 de noviembre", () => {
    expect(esTurnoFondoSobrantes(turno())).toBe(true);
    expect(esTurnoFondoSobrantes({ ...turno(), diasTrabajados: ["2026-11-09", "2026-11-10"] })).toBe(false);
    expect(esTurnoFondoSobrantes({ ...turno(), puntoVenta: "Mipyme" })).toBe(false);
  });

  it("suma el sobrante de Mipyme al pago solo al elegir entregarlo en un turno nuevo", () => {
    const cuadre = { ...turno(), ...newCuadre("Mipyme", []), diasTrabajados: turno().diasTrabajados,
      denominaciones: { "100": 10 } };
    expect(calcCuadre(cuadre)).toMatchObject({ salarioReal: 3000, sobranteEntregado: 0, propina: 0 });
    expect(calcCuadre({ ...cuadre, entregarSobranteMipyme: true })).toMatchObject({
      salarioReal: 4000, sobranteEntregado: 1000, propina: 0,
    });
  });
});

describe("Fondo antes del salario", () => {
  const turnoConFaltante = () => {
    const cuadre = turno();
    return {
      ...cuadre,
      diasTrabajados: ["2026-11-17", "2026-11-18"],
      salarioBase: 1728.3125,
      salarioDenominaciones: {},
      productos: [{
        id: "producto", nombre: "Producto", inicio: 1, entradas: 0, traslados: 0, final: 0,
        precio: 15375, costo: 7000,
      }],
      denominaciones: {},
    };
  };

  it("aplica 14.925 CUP antes del salario y separa los billetes del importe a pagar", () => {
    const cuadre = {
      ...turnoConFaltante(),
      fondoFaltantePropuesto: 14925,
      descuentoDeudas: 1780,
      salarioDenominaciones: { "50": 16, "20": 19, "10": 4 },
    };
    expect(calcCuadre(cuadre)).toMatchObject({
      diferencia: -15375,
      cubiertoConFondo: 14925,
      faltanteNeto: 450,
      descuentoFalta: 450,
      deudaDependiente: 0,
      salarioAntesDeudas: 3006.63,
      salarioReal: 1226.63,
      salarioPagado: 1220,
    });
  });

  it("arrastra al historial solo la deuda neta después del fondo y salario", () => {
    const cuadre = { ...turnoConFaltante(), finalizado: true, fondoFaltante: { monto: 10000, movimientoId: "movimiento" } };
    expect(calcCuadre(cuadre)).toMatchObject({
      cubiertoConFondo: 10000, faltanteNeto: 5375, descuentoFalta: 3456.63, deudaDependiente: 1918.37, salarioReal: 0,
    });
  });

  it("deja intacto el turno cerrado cuando se cancela el borrador con cobertura", () => {
    const original = useCuadreStore.getState();
    const cerrado = { ...turnoConFaltante(), finalizado: true };
    useCuadreStore.setState({ history: [cerrado] });
    try {
      useCuadreStore.getState().editCuadre(cerrado.id);
      useCuadreStore.getState().updateCurrent({ fondoFaltantePropuesto: 14925 });
      useCuadreStore.getState().cancelar();
      expect(useCuadreStore.getState().history).toEqual([cerrado]);
      expect(useCuadreStore.getState().originalesEdicion["Cafetería"]).toBeUndefined();
    } finally {
      useCuadreStore.setState(original);
    }
  });
});

it("muestra el pago histórico confirmado sin inventar denominaciones", () => {
  const r = calcCuadre({
    ...turno(), finalizado: true, salarioDenominaciones: {}, salarioPagadoSinDesglose: 2450,
  });
  expect(r.salarioPagado).toBe(2450);
});
