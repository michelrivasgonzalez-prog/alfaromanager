import type { RolSesion } from "@/lib/sesionUnificada";

export type VerificacionLocal = { token: string; hasta: number };

export function verificacionRenovada(token: string, rol: RolSesion, vence: string, solicitud: number): VerificacionLocal {
  const inactividad = (rol === "dependiente" ? 60 : 30) * 60_000;
  return { token, hasta: Math.min(Date.parse(vence), solicitud + inactividad) };
}

export function puedeContinuarLocalmente(
  verificacion: VerificacionLocal | null, token: string | undefined, ahora = Date.now(),
): boolean {
  return !!token && verificacion?.token === token && ahora < verificacion.hasta;
}
