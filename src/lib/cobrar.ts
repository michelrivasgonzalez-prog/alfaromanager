import { PIN_UNIFICADO_ACTIVO, sesionUnificadaActual } from "@/lib/sesionUnificada";
import { supabase } from "@/integrations/supabase/client";

export type Cliente = {
  id: string;
  nombre: string;
  telefono: string | null;
  observaciones: string | null;
  credito: number;
  uso_count: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type DeudaProducto = { nombre: string; cantidad: number; precio: number };

export type Deuda = {
  id: string;
  cliente_id: string;
  cuadre_id: string | null;
  cuadre_label: string | null;
  fecha: string;
  productos: DeudaProducto[];
  total: number;
  saldo: number;
  estado: "pendiente" | "parcial" | "pagada";
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type Abono = {
  id: string;
  cliente_id: string;
  monto: number;
  fecha: string;
  usuario_nombre: string | null;
  nota: string | null;
  reversa_de: string | null;
  origen?: "salario" | "fondo_sobrantes" | null;
  dependiente_nombre?: string | null;
  created_at: string;
};

export type AbonoAplicacion = {
  id: string;
  abono_id: string;
  deuda_id: string;
  monto: number;
  abono?: Abono | null;
};

export async function listClientes(): Promise<Cliente[]> {
  const { data, error } = await supabase
    .from("clientes")
    .select("*")
    .is("deleted_at", null)
    .order("uso_count", { ascending: false })
    .order("nombre", { ascending: true });
  if (error) throw error;
  return (data ?? []) as any;
}

/** Busca un cliente activo por nombre (sin distinguir mayúsculas ni espacios). */
export async function findClientePorNombre(nombre: string): Promise<Cliente | null> {
  const n = nombre.trim();
  if (!n) return null;
  const { data, error } = await supabase
    .from("clientes")
    .select("*")
    .is("deleted_at", null)
    .ilike("nombre", n)
    .limit(1);
  if (error) throw error;
  return ((data ?? [])[0] as any) ?? null;
}

export async function upsertCliente(c: Partial<Cliente> & { nombre: string }) {
  const nombre = c.nombre.trim();
  // Sin id explícito: reutilizar el cliente existente con el mismo nombre
  // para no crear perfiles duplicados.
  let id = c.id;
  if (!id) {
    const existente = await findClientePorNombre(nombre);
    if (existente) {
      if (
        c.telefono == null &&
        c.observaciones == null &&
        c.uso_count == null &&
        existente.nombre === nombre
      ) {
        return existente;
      }
      id = existente.id;
    }
  }
  const { data, error } = await supabase
    .from("clientes")
    .upsert({
      id,
      nombre,
      telefono: c.telefono ?? null,
      observaciones: c.observaciones ?? null,
      uso_count: c.uso_count ?? 0,
    })
    .select()
    .single();
  if (error) throw error;
  return data as any as Cliente;
}

export async function softDeleteCliente(id: string) {
  const { error } = await supabase
    .from("clientes")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function buscarDeuda(id: string): Promise<Deuda | null> {
  const { data, error } = await supabase.from("deudas").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (error) throw error;
  return data as Deuda | null;
}

export async function listDeudas(clienteId?: string): Promise<Deuda[]> {
  let q = supabase.from("deudas").select("*").is("deleted_at", null).order("fecha", { ascending: false });
  if (clienteId) q = q.eq("cliente_id", clienteId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((r: any) => ({ ...r, productos: r.productos ?? [] })) as any;
}

export async function crearDeuda(input: {
  cliente_id: string;
  cuadre_id?: string | null;
  cuadre_label?: string | null;
  productos: DeudaProducto[];
  total: number;
  fecha?: string;
  /** Si es true la deuda se guarda ya liquidada (saldo 0, estado "pagada"). */
  pagada?: boolean;
}) {
  const { data, error } = await supabase
    .from("deudas")
    .insert({
      cliente_id: input.cliente_id,
      cuadre_id: input.cuadre_id ?? null,
      cuadre_label: input.cuadre_label ?? null,
      productos: input.productos as any,
      total: input.total,
      saldo: input.pagada ? 0 : input.total,
      fecha: input.fecha ?? new Date().toISOString(),
      estado: input.pagada ? "pagada" : "pendiente",
    })
    .select()
    .single();
  if (error) throw error;
  // increment uso_count
  await supabase.rpc as any; // no-op if RPC missing
  const { data: cli } = await supabase.from("clientes").select("uso_count").eq("id", input.cliente_id).single();
  const nextUso = ((cli as any)?.uso_count ?? 0) + 1;
  await supabase.from("clientes").update({ uso_count: nextUso }).eq("id", input.cliente_id);
  return data as any as Deuda;
}

export async function actualizarDeuda(
  id: string,
  patch: Partial<Pick<Deuda, "total" | "saldo" | "estado" | "productos" | "cuadre_label" | "fecha">>
) {
  const { error } = await supabase.from("deudas").update(patch as any).eq("id", id);
  if (error) throw error;
}

export async function eliminarDeuda(id: string) {
  const { error } = await supabase
    .from("deudas")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function listAbonos(clienteId?: string): Promise<Abono[]> {
  const rows: Abono[] = [];
  for (let inicio = 0; ; inicio += 500) {
    let consulta = supabase.from("abonos").select("*").is("deleted_at", null);
    if (clienteId) consulta = consulta.eq("cliente_id", clienteId);
    const { data, error } = await consulta.order("fecha", { ascending: false }).order("id").range(inicio, inicio + 499);
    if (error) throw error;
    rows.push(...((data ?? []) as Abono[]));
    if (!data || data.length < 500) return rows;
  }
}

export async function listAbonosPorDeuda(clienteId: string): Promise<Record<string, AbonoAplicacion[]>> {
  const { data: abonos, error: abonosError } = await supabase
    .from("abonos")
    .select("*")
    .is("deleted_at", null)
    .eq("cliente_id", clienteId)
    .order("fecha", { ascending: false });
  if (abonosError) throw abonosError;

  const ids = (abonos ?? []).map((a: any) => a.id);
  if (ids.length === 0) return {};

  const { data: apps, error } = await (supabase as any)
    .from("abono_aplicaciones")
    .select("*")
    .in("abono_id", ids);
  if (error) throw error;

  const abonoById = new Map((abonos ?? []).map((a: any) => [a.id, a]));
  return (apps ?? []).reduce((acc: Record<string, AbonoAplicacion[]>, app: any) => {
    const row = { ...app, abono: abonoById.get(app.abono_id) ?? null } as AbonoAplicacion;
    acc[row.deuda_id] = [...(acc[row.deuda_id] ?? []), row];
    return acc;
  }, {});
}

function tokenCxC(): string {
  const token = sesionUnificadaActual()?.token;
  if (!token) throw new Error("Vuelve a iniciar sesión desde el acceso general.");
  return token;
}

export async function registrarAbono(input: {
  cliente_id: string;
  monto: number;
  aplicaciones: { deuda_id: string; monto: number }[];
  usuario_id?: string | null;
  usuario_nombre?: string | null;
  nota?: string | null;
}) {
  if (PIN_UNIFICADO_ACTIVO) {
    const { data, error } = await (supabase as any).rpc("alfaro_registrar_abono", {
      p_token: tokenCxC(), _cliente_id: input.cliente_id, _monto: input.monto,
      _aplicaciones: input.aplicaciones, _nota: input.nota ?? null,
    });
    if (error) throw error;
    return data as string;
  }
  const { data, error } = await supabase.rpc("registrar_abono" as any, {
    _cliente_id: input.cliente_id,
    _monto: input.monto,
    _aplicaciones: input.aplicaciones as any,
    _usuario_id: input.usuario_id ?? null,
    _usuario_nombre: input.usuario_nombre ?? null,
    _nota: input.nota ?? null,
    _fecha: null,
  } as any);
  if (error) throw error;
  return data as string;
}

export async function revertirAbono(input: {
  abono_id: string;
  usuario_id?: string | null;
  usuario_nombre?: string | null;
  nota?: string | null;
}) {
  if (PIN_UNIFICADO_ACTIVO) {
    const { data, error } = await (supabase as any).rpc("alfaro_revertir_abono", {
      p_token: tokenCxC(), _abono_id: input.abono_id, _nota: input.nota ?? null,
    });
    if (error) throw error;
    return data as string;
  }
  const { data, error } = await supabase.rpc("revertir_abono" as any, {
    _abono_id: input.abono_id,
    _usuario_id: input.usuario_id ?? null,
    _usuario_nombre: input.usuario_nombre ?? null,
    _nota: input.nota ?? null,
  } as any);
  if (error) throw error;
  return data as string;
}

export const fmt = (n: number) =>
  `$${Number(n || 0).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export interface AbonoPendiente {
  id: string;
  cliente_id: string;
  monto: number;
  aplicaciones: { deuda_id: string; monto: number }[];
  dependiente_id?: string | null;
  dependiente_nombre: string;
  nota?: string | null;
  estado: "pendiente" | "aprobado" | "rechazado";
  creado_at: string;
  limite_entrega_at: string;
  aprobado_por_id?: string | null;
  aprobado_por_nombre?: string | null;
  aprobado_at?: string | null;
  cliente?: { nombre: string; alias?: string | null };
}

export async function crearSolicitudAbono(input: {
  cliente_id: string;
  monto: number;
  aplicaciones: { deuda_id: string; monto: number }[];
  dependiente_id?: string | null;
  dependiente_nombre: string;
  nota?: string | null;
}) {
  if (PIN_UNIFICADO_ACTIVO) {
    const { data, error } = await (supabase as any).rpc("alfaro_crear_solicitud_abono", {
      p_token: tokenCxC(), p_cliente_id: input.cliente_id, p_monto: input.monto,
      p_aplicaciones: input.aplicaciones, p_nota: input.nota ?? null,
    });
    if (error) throw error;
    return data;
  }
  const { data, error } = await supabase
    .from("abonos_pendientes" as any)
    .insert({
      cliente_id: input.cliente_id,
      monto: input.monto,
      aplicaciones: input.aplicaciones,
      dependiente_id: input.dependiente_id ?? null,
      dependiente_nombre: input.dependiente_nombre,
      nota: input.nota ?? null,
      estado: "pendiente",
    } as any)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function listarAbonosPendientes(): Promise<AbonoPendiente[]> {
  const { data, error } = await supabase
    .from("abonos_pendientes" as any)
    .select("*, cliente:clientes(nombre)")
    .eq("estado", "pendiente")
    .order("creado_at", { ascending: false });

  if (error) throw error;
  return (data as any) ?? [];
}

export async function aprobarAbonoPendiente(
  solicitud: AbonoPendiente,
  admin: { id?: string | null; nombre?: string | null }
) {
  if (PIN_UNIFICADO_ACTIVO) {
    const { error } = await (supabase as any).rpc("alfaro_aprobar_abono_pendiente", { p_token: tokenCxC(), _solicitud_id: solicitud.id });
    if (error) throw error;
    return;
  }
  const { error } = await supabase.rpc("aprobar_abono_pendiente" as any, {
    _solicitud_id: solicitud.id,
    _admin_id: admin.id ?? null,
    _admin_nombre: admin.nombre ?? null,
  } as any);
  if (error) throw error;
}

export async function rechazarAbonoPendiente(id: string) {
  if (PIN_UNIFICADO_ACTIVO) {
    const { error } = await (supabase as any).rpc("alfaro_rechazar_abono_pendiente", { p_token: tokenCxC(), p_id: id });
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from("abonos_pendientes" as any)
    .update({ estado: "rechazado" } as any)
    .eq("id", id)
    .eq("estado", "pendiente");

  if (error) throw error;
}

export function origenAbono(abono: Abono) {
  if (abono.origen === "fondo_sobrantes") return "Fondo de Sobrantes";
  if (abono.origen === "salario" || abono.nota?.startsWith("Descontado del salario")) return "Salario";
  return "Pago directo";
}

export async function cerrarCuadreConAbono(cuadre: import("@/store/cuadreStore").Cuadre, disponible: number) {
  const plan = cuadre.planAbonoSalario;
  if (!plan) throw new Error("Falta el plan de abono del cuadre.");
  if (plan.nuevaDeuda) {
    const { data, error } = await (supabase as any).rpc("alfaro_cerrar_cuadre_con_deuda_turno", {
      p_token: tokenCxC(), datos: cuadre, cliente_id: plan.clienteId,
      aplicaciones: plan.aplicaciones, disponible, nueva_deuda: plan.nuevaDeuda,
    });
    if (error) throw error;
    return data as import("@/store/cuadreStore").Cuadre;
  }
  const { data, error } = await (supabase as any).rpc(PIN_UNIFICADO_ACTIVO ? "alfaro_cerrar_cuadre_con_abono" : "cerrar_cuadre_con_abono", {
    ...(PIN_UNIFICADO_ACTIVO ? { p_token: tokenCxC() } : {}),
    datos: cuadre, cliente_id: plan.clienteId, aplicaciones: plan.aplicaciones, disponible,
  });
  if (error) throw error;
  return data as import("@/store/cuadreStore").Cuadre;
}

export function normalizarDependiente(nombre: string) {
  const clave = nombre.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
  return clave === "camila san freeman" ? "kamila sanz friman" : clave;
}

export function resumirAbonos(abonos: Abono[]) {
  const porId = new Map(abonos.map((abono) => [abono.id, abono]));
  const resumen = { salario: 0, fondo: 0, directo: 0 };
  for (const abono of abonos) {
    const origen = origenAbono(porId.get(abono.reversa_de ?? "") ?? abono);
    const campo = origen === "Salario" ? "salario" : origen === "Fondo de Sobrantes" ? "fondo" : "directo";
    resumen[campo] += Math.round(Number(abono.monto) * 100);
  }
  return { salario: resumen.salario / 100, fondo: resumen.fondo / 100, directo: resumen.directo / 100 };
}
