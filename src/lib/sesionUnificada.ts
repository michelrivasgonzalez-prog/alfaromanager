import { supabase } from "@/integrations/supabase/client";
import { ensureCloudSession } from "@/lib/cloudBootstrap";

export const PIN_UNIFICADO_ACTIVO = true;
export type RolSesion = "admin" | "duena" | "dependiente";
export type SesionUnificada = {
  token: string;
  usuario_id: string;
  rol: RolSesion;
  nombre: string;
  vence: string;
};
export type PerfilDirectorio = { id: string; nombre: string; role: RolSesion };
const KEY = "alfaro-sesion-unificada-v1";
let generation = 0;
const roles = ["admin", "duena", "dependiente"];

async function rpc<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  if (!await ensureCloudSession()) throw new Error("No se pudo verificar la sesión con el servidor. Revisa la conexión e inténtalo de nuevo en un minuto.");
  const { data, error } = await (supabase as any).rpc(nombre, args);
  if (error) throw new Error(error.message || "No se pudo verificar la sesión.");
  if (data && typeof data === "object" && "error" in data) throw new Error(String(data.error));
  return data as T;
}

export function sesionUnificadaActual(usuarioId?: string | null): SesionUnificada | null {
  if (!PIN_UNIFICADO_ACTIVO) return null;
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as SesionUnificada | null;
    if (!s || !/^[a-f0-9]{64}$/.test(s.token) || !s.usuario_id || !roles.includes(s.rol) ||
        !Number.isFinite(Date.parse(s.vence)) || Date.parse(s.vence) <= Date.now() ||
        (usuarioId != null && s.usuario_id !== usuarioId)) return null;
    return s;
  } catch { return null; }
}

function publicar(s: SesionUnificada | null) {
  if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
  else sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event("alfaro:sesion-unificada"));
}

export async function iniciarSesionUnificada(pin: string): Promise<SesionUnificada> {
  if (!PIN_UNIFICADO_ACTIVO) throw new Error("La autenticación unificada todavía no está habilitada.");
  if (!/^[0-9]{6}$/.test(pin)) throw new Error("Introduce un PIN de seis dígitos.");
  const intento = ++generation;
  const s = await rpc<SesionUnificada>("alfaro_iniciar_sesion", { pin });
  if (!s || !/^[a-f0-9]{64}$/.test(s.token) || !s.usuario_id || !roles.includes(s.rol) ||
      !Number.isFinite(Date.parse(s.vence)) || Date.parse(s.vence) <= Date.now())
    throw new Error("La respuesta de autenticación no es válida.");
  if (intento !== generation) {
    await rpc("alfaro_cerrar_sesion", { token: s.token }).catch(console.warn);
    throw new Error("La sesión cambió durante el acceso.");
  }
  publicar(s);
  return s;
}

export async function comprobarSesionUnificada(renovar = false): Promise<boolean> {
  const s = sesionUnificadaActual();
  if (!s) return false;
  const ok = await rpc<boolean>(renovar ? "alfaro_renovar_actividad" : "alfaro_comprobar_sesion", { token: s.token });
  return ok === true && sesionUnificadaActual()?.token === s.token;
}

export async function directorioUnificado(): Promise<PerfilDirectorio[]> {
  const s = sesionUnificadaActual();
  if (!s) throw new Error("Inicia sesión para consultar usuarios.");
  const rows = await rpc<PerfilDirectorio[]>("alfaro_directorio", { token: s.token });
  if (sesionUnificadaActual()?.token !== s.token) throw new Error("La sesión cambió.");
  return rows;
}

export async function cerrarSesionUnificada(): Promise<void> {
  ++generation;
  const s = sesionUnificadaActual();
  publicar(null);
  if (s) await rpc("alfaro_cerrar_sesion", { token: s.token }).catch(console.warn);
}

export async function gestionarUsuarioUnificado(accion: "crear" | "editar" | "pin" | "eliminar", perfil: string, datos: { nombre?: string; role?: RolSesion; pin?: string } = {}): Promise<PerfilDirectorio> {
  const s = sesionUnificadaActual();
  if (!s || (s.rol !== "admin" && s.rol !== "duena")) throw new Error("Requiere una sesión administrativa.");
  const result = await rpc<PerfilDirectorio>("alfaro_gestionar_usuario", {
    p_token: s.token, p_accion: accion, p_perfil: perfil,
    p_nombre: datos.nombre ?? null, p_rol: datos.role ?? null, p_pin: datos.pin ?? null,
  });
  if (sesionUnificadaActual()?.token !== s.token) throw new Error("La sesión cambió.");
  return result;
}
