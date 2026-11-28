import { supabase } from "@/integrations/supabase/client";
import { ensureCloudSession } from "@/lib/cloudBootstrap";
import { create } from "zustand";
import { usePinStore } from "@/store/pinStore";
import { sessionIsValid } from "@/lib/sessionClock";
import type { Cuadre } from "@/store/cuadreStore";

export type MovimientoFondo = {
  id: string;
  detalles?: {
    origen?: string;
    cuadre_id?: string;
    ajuste_pendiente?: { monto: number; total: number };
    ajuste_cuadre?: { registrado_por: string; registrado_en: string; total: number };
    ajuste_confirmado?: { confirmado_por: string; confirmado_en: string; total: number };
  };
  cuadre_id: string | null;
  punto_venta: string;
  tipo: "ingreso" | "retiro";
  estado: "pendiente" | "confirmado" | "anulado";
  monto: number;
  dependiente: string | null;
  periodo_desde: string | null;
  periodo_hasta: string | null;
  motivo: string;
  realizado_por: string;
  realizado_en: string;
  confirmado_por: string | null;
  confirmado_en: string | null;
};

type ResumenFondo = {
  saldo: {
    saldo_disponible: number;
    pendiente_ingresar: number;
    ingresos_confirmados: number;
    retiros_confirmados: number;
  };
  movimientos: MovimientoFondo[];
};

export type AuditoriaFondo = {
  id: string;
  fecha: string;
  tipo_accion: string;
  estado_anterior: MovimientoFondo | null;
  estado_nuevo: MovimientoFondo | null;
};

type SesionPin = { usuario_id: string; rol: "admin" | "duena"; token: string; vence: string };
import { PIN_UNIFICADO_ACTIVO, sesionUnificadaActual } from "@/lib/sesionUnificada";
export { PIN_UNIFICADO_ACTIVO } from "@/lib/sesionUnificada";

type RespuestaPin = SesionPin | { limitado: true } | null;

const cliente = supabase as unknown as {
  rpc: (nombre: string, args: Record<string, unknown>) =>
    PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
};

const CAJA_STORAGE_KEY = "alfarocafe-caja-session";

function cargarSesionGuardada(): SesionPin | null {
  if (PIN_UNIFICADO_ACTIVO) return null;
  try {
    const raw = localStorage.getItem(CAJA_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SesionPin;
    const state = usePinStore.getState();
    const user = state.users.find(u => u.id === state.currentUserId);
    const expires = Date.parse(parsed?.vence ?? "");
    if (parsed?.token && Number.isFinite(expires) && expires > Date.now() &&
        (!usePinStore.persist.hasHydrated() ||
          (user?.id === parsed.usuario_id && user?.role === parsed.rol &&
           sessionIsValid(state.sessionClock, user?.role)))) {
      return parsed;
    }
    localStorage.removeItem(CAJA_STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}

function cajaUnificada(): SesionPin | null {
  const s = sesionUnificadaActual();
  return s && (s.rol === "admin" || s.rol === "duena") ? { ...s, rol: s.rol } : null;
}
let sesion: SesionPin | null = cargarSesionGuardada();
export const useSesionCaja = create<{ cuenta: string | null }>(() => ({
  cuenta: (PIN_UNIFICADO_ACTIVO ? cajaUnificada() : sesion)?.usuario_id ?? null,
}));

window.addEventListener("alfaro:sesion-unificada", () => {
  if (PIN_UNIFICADO_ACTIVO) useSesionCaja.setState({ cuenta: cajaUnificada()?.usuario_id ?? null });
});

function guardarSesion(s: SesionPin | null) {
  sesion = s;
  useSesionCaja.setState({ cuenta: s?.usuario_id ?? null });
  try {
    if (s) {
      localStorage.setItem(CAJA_STORAGE_KEY, JSON.stringify(s));
    } else {
      localStorage.removeItem(CAJA_STORAGE_KEY);
    }
  } catch {
    // ignorar error de storage
  }
}

export async function salirCaja() {
  if (PIN_UNIFICADO_ACTIVO) return;
  const anterior = sesion;
  guardarSesion(null);
  if (anterior) await cliente.rpc(PIN_UNIFICADO_ACTIVO ? "alfaro_cerrar_sesion" : "cerrar_caja_con_pin", { token: anterior.token });
}

function validarCajaConPerfil() {
  if (!sesion || !usePinStore.persist.hasHydrated()) return;
  const state = usePinStore.getState();
  const user = state.users.find(u => u.id === state.currentUserId);
  if (user?.id !== sesion.usuario_id || user?.role !== sesion.rol ||
      !sessionIsValid(state.sessionClock, user?.role)) {
    void salirCaja().catch(console.warn);
  }
}
usePinStore.persist.onFinishHydration(validarCajaConPerfil);
usePinStore.subscribe((actual, anterior) => {
  if (actual.currentUserId !== anterior.currentUserId || actual.users !== anterior.users ||
      actual.sessionClock !== anterior.sessionClock) validarCajaConPerfil();
});

export async function entrarConPinDeCaja(pin: string) {
  if (PIN_UNIFICADO_ACTIVO) throw new Error("Utiliza el inicio de sesión general.");
  const initial = usePinStore.getState();
  const initialId = initial.currentUserId;
  const initialStart = initial.sessionClock?.start;
  if (!await ensureCloudSession()) throw new Error("Conéctate a internet para verificar el PIN de caja.");
  const { data, error } = await cliente.rpc(PIN_UNIFICADO_ACTIVO ? "alfaro_iniciar_sesion" : "iniciar_caja_con_pin", { pin });
  if (PIN_UNIFICADO_ACTIVO && data && typeof data === "object" && "error" in data) throw new Error(String(data.error));
  if (error?.code === "PGRST202") return null;
  if (error) throw new Error("No se pudo verificar el PIN de caja.");
  const respuesta = data as RespuestaPin;
  if (!respuesta) return null;
  if ("limitado" in respuesta) throw new Error("Demasiados intentos. Espera unos minutos y vuelve a probar.");

  const current = usePinStore.getState();
  if (current.currentUserId !== initialId || current.sessionClock?.start !== initialStart ||
      (initialId && (initialId !== respuesta.usuario_id || !sessionIsValid(current.sessionClock, respuesta.rol)))) {
    await cliente.rpc(PIN_UNIFICADO_ACTIVO ? "alfaro_cerrar_sesion" : "cerrar_caja_con_pin", { token: respuesta.token });
    throw new Error("La sesión cambió o el PIN pertenece a otro usuario.");
  }
  // Verificar Caja no debe reiniciar el reloj general ni cambiar de perfil.
  const perfil = initialId
    ? current.users.find(u => u.id === initialId && u.role === respuesta.rol)
    : current.activarPerfilVerificado(respuesta.usuario_id, respuesta.rol);
  if (!perfil) {
    await cliente.rpc(PIN_UNIFICADO_ACTIVO ? "alfaro_cerrar_sesion" : "cerrar_caja_con_pin", { token: respuesta.token });
    throw new Error("Este perfil de caja no está disponible en el dispositivo. Sincroniza los usuarios e inténtalo de nuevo.");
  }
  guardarSesion(respuesta);
  return perfil;
}

async function rpcCaja<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const actual = PIN_UNIFICADO_ACTIVO ? cajaUnificada() : sesion;
  const state = usePinStore.getState();
  const user = state.users.find(u => u.id === state.currentUserId);
  if (!actual || Date.parse(actual.vence) <= Date.now() || user?.id !== actual.usuario_id ||
      user?.role !== actual.rol || !sessionIsValid(state.sessionClock, user?.role)) {
    void salirCaja().catch(console.warn);
    throw new Error("Vuelve a iniciar sesión desde el acceso general.");
  }
  const { data, error } = await cliente.rpc(nombre, { ...args, token: actual.token });
  if (error?.code === "42501" && PIN_UNIFICADO_ACTIVO && sesionUnificadaActual()?.token === actual.token) state.logout();
  else if (error?.code === "42501" && sesion === actual) void salirCaja().catch(console.warn);
  if (error) throw new Error(error.message);
  return data as T;
}

function operar<T>(accion: string, solicitud: Record<string, unknown> = {}) {
  return rpcCaja<T>("operar_caja_sobrantes", { accion, solicitud });
}

export const listarCaja = () => operar<ResumenFondo>("listar");

export const consultarSobrante = (cuadreId: string) =>
  operar<{ movimiento: MovimientoFondo | null; auditoria: AuditoriaFondo[] }>("consultar", { cuadreId });

export const reclasificarSobrante = (
  cuadre: Cuadre, monto: number, salarioBruto: number, salarioPagado: number | null, motivo: string,
) => operar<MovimientoFondo>("reclasificar", {
  cuadreId: cuadre.id, datos: cuadre, monto, salarioBruto, salarioPagado, motivo,
});

export const confirmarSobrante = (movimientoId: string) =>
  operar<MovimientoFondo>("confirmar", { movimientoId });

export const retirarSobrante = (movimientoId: string, monto: number, motivo: string) =>
  operar<MovimientoFondo>("retirar", { movimientoId, monto, motivo });

export const fechaCaja = (fecha: string) => new Date(fecha).toLocaleString("es");

export const montoCaja = (monto: number) =>
  `${monto.toLocaleString("es", { maximumFractionDigits: 2 })} CUP`;

export function compensarDeudaFondo(operacion: string, cliente: string, deuda: string, importe: number, motivo: string) {
  return rpcCaja<string>("compensar_deuda_fondo", { operacion, cliente, deuda, importe, motivo });
}

export function vincularFaltanteKamila(cliente: string, datos: Cuadre) {
  return rpcCaja<string>("vincular_faltante_kamila", { cliente, datos });
}

export const TURNO_KAMILA_FALTANTE = "8fe85acf-9a34-4760-ab8e-18d746f76ea5";

export function deudaPorFaltante(faltante: number, salarioAbsorbido: number) {
  return Math.max(0, Math.round(faltante * 100) - Math.round(salarioAbsorbido * 100)) / 100;
}

export const conciliarSobranteEditado = (cuadreId: string, esperado: number) =>
  rpcCaja<MovimientoFondo>("conciliar_sobrante_editado", { cuadre_id: cuadreId, esperado });

export const confirmarAjusteSobrante = (movimientoId: string, esperado: number) =>
  rpcCaja<MovimientoFondo>("confirmar_ajuste_sobrante", { movimiento_id: movimientoId, esperado });

export const consultarFondoParaCuadre = (cuadreId: string) =>
  rpcCaja<{ saldoDisponible: number; montoAplicado: number; requiereRevision?: string }>("consultar_fondo_para_cuadre", { cuadre_id: cuadreId });

export const cerrarCuadreConFondo = (datos: Cuadre, operacion: string, esperado: Cuadre | null) =>
  rpcCaja<Cuadre>("cerrar_cuadre_con_fondo", { datos, operacion, esperado });
