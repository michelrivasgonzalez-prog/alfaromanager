import { marcarPrecuadreConciliado } from "@/lib/turnos";
import { supabase } from "@/integrations/supabase/client";
import { CatalogoItem, Cuadre, Settings, normalizeCatalogoOrden, useCuadreStore } from "@/store/cuadreStore";
import { ensureCloudSession } from "@/lib/cloudBootstrap";
import { PIN_UNIFICADO_ACTIVO, comprobarSesionUnificada, directorioUnificado, gestionarUsuarioUnificado, sesionUnificadaActual } from "@/lib/sesionUnificada";
import type { PinUser } from "@/store/pinStore";
import { unificarCatalogo, unificarCuadre } from "@/lib/unificar";
import { pullBorradores } from "@/lib/borradores";
import { cuadreProtegidoParaUnificacion, detalleErrorSync } from "@/lib/syncSegura";

function guardiaPerfilSync() {
  const token = sesionUnificadaActual()?.token;
  return () => {
    if (PIN_UNIFICADO_ACTIVO && (!token || sesionUnificadaActual()?.token !== token)) throw new Error("La sesión cambió durante la sincronización.");
  };
}

/**
 * Sincronización cloud-first con borrado real.
 *
 * Reglas clave:
 *  - La nube es la fuente de verdad al abrir/sincronizar.
 *  - Las altas/ediciones se empujan en el momento de hacerlas.
 *  - Las eliminaciones son DELETE reales, sin guardar tombstones en la nube.
 *  - Si una tabla remota está vacía y el dispositivo tiene datos locales, el admin la siembra.
 */
export async function fullSync(role: "admin" | "duena" | "dependiente" | null) {
  if (!role) return;
  const { usePinStore } = await import("@/store/pinStore");
  const initial = usePinStore.getState();
  const userId = initial.currentUserId;
  const started = initial.sessionClock?.start;
  const stillAuthorized = () => {
    const s = usePinStore.getState();
    return !!userId && !!started && s.currentUserId === userId &&
      s.sessionClock?.start === started && s.users.find(u => u.id === userId)?.role === role;
  };
  if (!stillAuthorized()) return;
  // La dueña tiene los mismos privilegios que el admin.
  const isAdmin = role === "admin" || role === "duena";
  if (!await ensureCloudSession()) throw new Error("No se pudo iniciar la sesión de nube. Revisa la conexión.");
  if (PIN_UNIFICADO_ACTIVO && !await comprobarSesionUnificada()) {
    throw new Error("La sesión necesita volver a verificarse antes de sincronizar.");
  }
  const etapa = async (nombre: string, ejecutar: () => Promise<unknown>) => {
    if (!stillAuthorized()) return;
    try { await ejecutar(); }
    catch (error) { throw new Error(nombre + ": " + detalleErrorSync(error)); }
  };
  await etapa("Usuarios", () => syncPinUsers(isAdmin));
  await etapa("Configuración", () => syncSettings(isAdmin));
  await etapa("Catálogo", () => syncCatalogo(isAdmin));
  await etapa("Dependientes", () => syncDependientes(isAdmin));
  await etapa("Cuadres", () => syncCuadres(isAdmin));
  if (isAdmin) await etapa("Unificación", aplicarUnificacion);
  if (!PIN_UNIFICADO_ACTIVO || isAdmin) await etapa("Borradores", pullBorradores);
}

/** Unifica productos repetidos/renombrados en catálogo e historial y sube los cambios. */
async function aplicarUnificacion() {
  const verificarPerfil = guardiaPerfilSync();
  const st = useCuadreStore.getState();
  const cats = st.settings.categorias ?? [];
  const { catalogo, cambiado } = unificarCatalogo(st.catalogo);
  if (cambiado) {
    useCuadreStore.setState({ catalogo: normalizeCatalogoOrden(catalogo) });
    verificarPerfil();
    await pushAllCatalogo();
    verificarPerfil();
  }
  const cat = useCuadreStore.getState().catalogo;
  const cambiados: Cuadre[] = [];
  const history = useCuadreStore.getState().history.map((c) => {
    // Los cuadres vinculados a operaciones financieras requieren su flujo
    // autorizado; la sincronización no debe intentar renombrarlos o reordenarlos.
    if (cuadreProtegidoParaUnificacion(c)) return c;
    const n = unificarCuadre(c, cat, cats);
    if (n) cambiados.push(n);
    return n ?? c;
  });
  if (cambiados.length) {
    // No presentar cambios locales como guardados si la nube los rechaza.
    verificarPerfil();
    await upsertCuadres(cambiados);
    verificarPerfil();
    useCuadreStore.setState((actual) => ({
      history: actual.history.map(c => history.find(h=>h.id===c.id && cambiados.some(n=>n.id===h.id)) ?? c),
    }));
  }
}

/**
 * Actualiza el directorio local desde la nube sin borrar ni sobrescribir perfiles.
 */
export async function syncPinUsers(_isAdmin: boolean) {
  const { usePinStore } = await import("@/store/pinStore");
  const merged: PinUser[] = await pullPinUsers();
  const current = usePinStore.getState();
  const before = current.users.find(u => u.id === current.currentUserId);
  const after = merged.find(u => u.id === current.currentUserId);
  // Never transfer an authenticated session to a different profile, and never
  // allow an old local snapshot to overwrite remote credentials.
  if (current.currentUserId && (!before || !after || before.role !== after.role || before.pinHash !== after.pinHash)) {
    current.logout();
  }
  usePinStore.setState({ users: merged });
}

export async function pullPinUsers(): Promise<PinUser[]> {
  if (PIN_UNIFICADO_ACTIVO) return (await directorioUnificado()).map(p => ({ ...p, pinHash: "" }));
  if (!await ensureCloudSession()) throw new Error("No hay sesión de nube disponible.");
  const { data, error } = await (supabase as any)
    .from("pin_users")
    .select("*")
    .is("deleted_at", null);
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    id: r.id,
    nombre: r.nombre,
    role: r.role as any,
    pinHash: r.pin_hash,
    recoveryEmail: r.recovery_email ?? undefined,
  }));
}

export async function pushPinUser(u: PinUser) {
  if (PIN_UNIFICADO_ACTIVO) {
    await gestionarUsuarioUnificado("editar", u.id, { nombre: u.nombre, role: u.role });
    return;
  }
  if (!await ensureCloudSession()) throw new Error("Conéctate a internet para guardar el usuario.");
  const table = () => (supabase as any).from("pin_users");
  const { data: previous, error: readError } = await table().select("id, deleted_at").eq("id", u.id).maybeSingle();
  if (readError) throw readError;
  if (previous?.deleted_at) throw new Error("Este usuario fue eliminado. No se puede reactivar desde una copia antigua.");
  const values = { nombre: u.nombre, role: u.role, pin_hash: u.pinHash, recovery_email: u.recoveryEmail ?? null };
  if (!previous) {
    const { error } = await table().insert({ id: u.id, ...values });
    if (error) throw error;
    return;
  }
  const { data, error } = await table().update(values).eq("id", u.id).is("deleted_at", null).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("El usuario ya no está activo.");
}

export async function deletePinUserRemote(id: string) {
  if (PIN_UNIFICADO_ACTIVO) {
    await gestionarUsuarioUnificado("eliminar", id);
    return;
  }
  if (!await ensureCloudSession()) throw new Error("Conéctate a internet para eliminar el usuario.");
  const { error } = await (supabase as any).from("pin_users")
    .update({ deleted_at: new Date().toISOString() }).eq("id", id).is("deleted_at", null);
  if (error) throw error;
}

// ---------- Ajustes ----------
async function syncSettings(isAdmin: boolean) {
  if (PIN_UNIFICADO_ACTIVO && !isAdmin) {
    const s = sesionUnificadaActual();
    if (!s) throw new Error("No hay sesión unificada.");
    const { data, error } = await (supabase as any).rpc("alfaro_configuracion_dependiente", { token: s.token });
    if (error) throw error;
    if (sesionUnificadaActual()?.token !== s.token) return;
    if (data) useCuadreStore.setState({ settings: { ...useCuadreStore.getInitialState().settings, ...(data.settings ?? {}) }, settingsUpdatedAt: data.updated_at });
    return;
  }
  const verificarPerfil = guardiaPerfilSync();
  const state = useCuadreStore.getState() as any;
  const localUpdated = new Date(state.settingsUpdatedAt ?? "1970-01-01T00:00:00.000Z").getTime();
  const { data, error } = await (supabase as any)
    .from("app_settings")
    .select("settings, updated_at")
    .eq("id", "global")
    .maybeSingle();
  if (error) throw error;
  verificarPerfil();

  if (!data) {
    if (isAdmin) await pushSettings(state.settings);
    return;
  }

  const remoteUpdated = new Date(data.updated_at ?? 0).getTime();
  if (isAdmin && localUpdated > remoteUpdated + 1000) {
    await pushSettings(state.settings);
    return;
  }

  useCuadreStore.setState({
    settings: { ...state.settings, ...(data.settings ?? {}) },
    settingsUpdatedAt: data.updated_at,
  } as any);
}

export async function pushSettings(settings?: Settings) {
  await ensureCloudSession();
  const next = settings ?? useCuadreStore.getState().settings;
  const { error } = await (supabase as any).from("app_settings").upsert({
    id: "global",
    settings: next as any,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

// ---------- Catálogo ----------
async function syncCatalogo(isAdmin: boolean) {
  if (PIN_UNIFICADO_ACTIVO && !isAdmin) {
    const s = sesionUnificadaActual();
    if (!s) throw new Error("No hay sesión unificada.");
    const { data, error } = await (supabase as any).rpc("alfaro_catalogo_dependiente", { token: s.token });
    if (error) throw error;
    if (sesionUnificadaActual()?.token !== s.token) return;
    useCuadreStore.setState({ catalogo: normalizeCatalogoOrden((data ?? []).map((r: any) => ({
      id: r.id, nombre: r.nombre, precio: Number(r.precio), costo: 0,
      codigoBarras: r.codigo_barras ?? undefined, codigosAdicionales: r.codigos_barras ?? [],
      fotoUrl: r.foto_url ?? undefined, orden: Number(r.orden ?? 0), categoria: r.categoria ?? undefined,
      punto: r.punto ?? undefined,
    }))) });
    return;
  }
  const verificarPerfil = guardiaPerfilSync();
  // Si un cuadre se cerró sin conexión, su catálogo actualizado se sube primero.
  if (!PIN_UNIFICADO_ACTIVO && localStorage.getItem("alfaro-catalogo-pending") === "1") {
    await pushAllCatalogo();
    localStorage.removeItem("alfaro-catalogo-pending");
  }
  const state = useCuadreStore.getState();
  let { data: remote, error } = await (supabase as any)
    .from("catalogo")
    .select("id, nombre, precio, costo, punto, orden, categoria, codigo_barras, codigos_barras, foto_url")
    .is("deleted_at", null);
  // La migración de códigos múltiples es compatible con el catálogo anterior.
  if (error && /codigos_barras/i.test(error.message ?? "")) {
    ({ data: remote, error } = await (supabase as any)
      .from("catalogo")
      .select("id, nombre, precio, costo, punto, orden, categoria, codigo_barras")
      .is("deleted_at", null));
  }
  if (error && /codigo_barras/i.test(error.message ?? "")) {
    ({ data: remote, error } = await (supabase as any)
      .from("catalogo")
      .select("id, nombre, precio, costo, punto, orden, categoria")
      .is("deleted_at", null));
  }
  if (error) throw error;
  verificarPerfil();
  const remoteRows: any[] = remote ?? [];

  if (remoteRows.length === 0 && isAdmin && state.catalogo.length > 0) {
    await upsertCatalogItems(state.catalogo);
    return;
  }

  const merged = normalizeCatalogoOrden(
    remoteRows.map((r: any) => ({
      id: r.id,
      nombre: r.nombre,
      codigoBarras: r.codigo_barras ?? state.catalogo.find((c) => c.id === r.id)?.codigoBarras,
      codigosAdicionales: r.codigos_barras ?? state.catalogo.find((c) => c.id === r.id)?.codigosAdicionales ?? [],
      fotoUrl: r.foto_url ?? state.catalogo.find((c) => c.id === r.id)?.fotoUrl ?? undefined,
      precio: Number(r.precio),
      costo: Number(r.costo),
      orden: Number(r.orden ?? 0),
      categoria: r.categoria ?? undefined,
      punto: (r.punto as "Cafetería" | "Mipyme" | undefined) || undefined,
    }))
  );

  useCuadreStore.setState({
    catalogo: merged,
    tombstones: { ...state.tombstones, catalogo: {} },
  });
}


// ---------- Dependientes ----------
async function syncDependientes(isAdmin: boolean) {
  const verificarPerfil = guardiaPerfilSync();
  const state = useCuadreStore.getState();
  const { data: remote, error } = await (supabase as any)
    .from("dependientes")
    .select("nombre")
    .is("deleted_at", null);
  if (error) throw error;
  verificarPerfil();
  const remoteRows: any[] = remote ?? [];

  if (remoteRows.length === 0 && isAdmin && state.dependientes.length > 0) {
    const { error: upError } = await (supabase as any)
      .from("dependientes")
      .upsert(state.dependientes.map((n) => ({ nombre: n })), { onConflict: "nombre" });
    if (upError) throw upError;
    return;
  }

  const merged = Array.from(new Set(remoteRows.map((r) => String(r.nombre)))).sort((a, b) =>
    a.localeCompare(b)
  );

  useCuadreStore.setState({
    dependientes: merged,
    tombstones: { ...state.tombstones, dependientes: {} },
  });
}

// ---------- Cuadres ----------
async function syncCuadres(isAdmin: boolean) {
  const verificarPerfil = guardiaPerfilSync();
  // 1) Subir primero los cuadres guardados sin conexión, para no perderlos.
  if (!PIN_UNIFICADO_ACTIVO || isAdmin) await flushPendingCuadres();
  verificarPerfil();

  const state = useCuadreStore.getState();
  const { data: remote, error } = await (supabase as any)
    .from("cuadres")
    .select("id, data")
    .is("deleted_at", null);
  if (error) throw error;
  verificarPerfil();
  const remoteRows: any[] = remote ?? [];

  if (remoteRows.length === 0 && isAdmin && state.history.length > 0) {
    await upsertCuadres(state.history.filter((cuadre) => !cuadre.sobranteGestion));
    return;
  }

  const remoteList: Cuadre[] = remoteRows.map((r) => r.data as Cuadre);
  const remoteIds = new Set(remoteList.map((c) => c.id));
  // Conservar los cuadres locales que todavía no se pudieron subir.
  const pending = new Set(useCuadreStore.getState().pendingCuadres ?? []);
  const localPendientes = PIN_UNIFICADO_ACTIVO && !isAdmin ? [] : useCuadreStore
    .getState()
    .history.filter((c) => pending.has(c.id) && !remoteIds.has(c.id));

  const merged: Cuadre[] = [...remoteList, ...localPendientes].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );

  useCuadreStore.setState({
    history: merged,
    tombstones: { ...state.tombstones, cuadres: {} },
  });
}

/** Sube los cuadres marcados como pendientes (guardados sin conexión). */
export async function flushPendingCuadres() {
  const verificarPerfil = guardiaPerfilSync();
  const st = useCuadreStore.getState();
  const ids = st.pendingCuadres ?? [];
  if (ids.length === 0) return;
  for (const id of ids) {
    verificarPerfil();
    const c = useCuadreStore.getState().history.find((h) => h.id === id);
    if (!c) {
      useCuadreStore.getState().clearPendingCuadre(id);
      continue;
    }
    await pushCuadre(c); // si falla, lanza y se reintenta en la próxima sincronización
    verificarPerfil();
    useCuadreStore.getState().clearPendingCuadre(id);
  }
}

export async function pullCuadre(id: string) {
  await ensureCloudSession();
  const { data, error } = await supabase.from("cuadres").select("data").eq("id", id).is("deleted_at", null).single();
  if (error) throw error;
  const cuadre = data.data as unknown as Cuadre;
  useCuadreStore.setState((state) => ({
    history: state.history.map((item) => item.id === id ? cuadre : item),
  }));
  return cuadre;
}

export async function pushCuadre(c: Cuadre) {
  await ensureCloudSession();
  const { data: persisted, error } = await supabase.from("cuadres").upsert({
    id: c.id,
    punto_venta: c.puntoVenta,
    fecha: c.fecha,
    dependiente: c.dependiente || null,
    finalizado: c.finalizado,
    data: c as any,
    deleted_at: null,
  }).select("data").single();
  if (error) throw error;
  const remote = persisted.data as unknown as Cuadre;
  if (remote.sobranteGestion) {
    useCuadreStore.setState((state) => ({
      history: state.history.map((item) => item === c ? remote : item),
    }));
  }
  if (c.finalizado && c.precuadre?.turnoId) {
    await marcarPrecuadreConciliado(c.precuadre.turnoId);
  }
}

async function upsertCuadres(cuadres: Cuadre[]) {
  if (cuadres.length === 0) return;
  const { error } = await (supabase as any).from("cuadres").upsert(
    cuadres.map((c) => ({
      id: c.id,
      punto_venta: c.puntoVenta,
      fecha: c.fecha,
      dependiente: c.dependiente || null,
      finalizado: c.finalizado,
      data: c as any,
      deleted_at: null,
    }))
  );
  if (error) throw error;
}

function filaCatalogo(c: CatalogoItem) {
  return {
    id: c.id,
    nombre: c.nombre,
    precio: c.precio,
    costo: c.costo,
    orden: c.orden ?? 0,
    categoria: c.categoria ?? null,
    punto: c.punto ?? null,
    codigo_barras: c.codigoBarras || null,
    codigos_barras: c.codigosAdicionales ?? [],
    foto_url: c.fotoUrl || null,
    deleted_at: null,
  };
}

export async function pushCatalogItem(c: CatalogoItem) {
  await ensureCloudSession();
  const { error } = await (supabase as any).from("catalogo").upsert(filaCatalogo(c));
  if (!error) return;

  if (/codigos_barras/i.test(error.message ?? "")) {
    if ((c.codigosAdicionales?.length ?? 0) > 0) {
      throw new Error("Falta ejecutar el SQL de códigos múltiples en Lovable.");
    }
    const { codigos_barras, ...anterior } = filaCatalogo(c);
    const { error: errorAnterior } = await (supabase as any).from("catalogo").upsert(anterior);
    if (!errorAnterior) return;
    if (/codigo_barras/i.test(errorAnterior.message ?? "") && !c.codigoBarras) {
      const { codigo_barras, ...sinCodigos } = anterior;
      const { error: ultimoError } = await (supabase as any).from("catalogo").upsert(sinCodigos);
      if (ultimoError) throw ultimoError;
      return;
    }
    throw errorAnterior;
  }
  if (/codigo_barras/i.test(error.message ?? "")) {
    throw new Error("Falta ejecutar el SQL del catálogo de códigos de barras.");
  }
  throw error;
}

async function upsertCatalogItems(items: CatalogoItem[]) {
  if (!items.length) return;
  const rows = items.map(filaCatalogo);
  const { error } = await (supabase as any).from("catalogo").upsert(rows);
  if (!error) return;

  if (/codigos_barras/i.test(error.message ?? "")) {
    if (items.some((c) => (c.codigosAdicionales?.length ?? 0) > 0)) {
      throw new Error("La nube no permite guardar los códigos adicionales hasta aplicar el SQL.");
    }
    const sinAdicionales = rows.map(({ codigos_barras, ...r }) => r);
    const { error: e } = await (supabase as any).from("catalogo").upsert(sinAdicionales);
    if (!e) return;
    if (!/codigo_barras/i.test(e.message ?? "")) throw e;
  }
  if (/codigo_barras/i.test(error.message ?? "")) {
    if (items.some((c) => !!c.codigoBarras || (c.codigosAdicionales?.length ?? 0) > 0)) {
      throw new Error("La nube todavía no tiene la migración de códigos de barras.");
    }
    const legacy = rows.map(({ codigo_barras, codigos_barras, ...r }) => r);
    const { error: e } = await (supabase as any).from("catalogo").upsert(legacy);
    if (e) throw e;
    return;
  }
  throw error;
}

export async function deleteCatalogItem(id: string) {
  await ensureCloudSession();
  const { error } = await (supabase as any).from("catalogo").delete().eq("id", id);
  if (error) throw error;
}

export async function pushDependiente(nombre: string) {
  await ensureCloudSession();
  const { error } = await supabase.from("dependientes").upsert({ nombre }, { onConflict: "nombre" });
  if (error) throw error;
}

export async function deleteDependiente(nombre: string) {
  await ensureCloudSession();
  const { error } = await (supabase as any).from("dependientes").delete().eq("nombre", nombre);
  if (error) throw error;
}

export async function deleteCuadreRemote(id: string) {
  await ensureCloudSession();
  const { error } = await (supabase as any).from("cuadres").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Sube todo el catálogo local y borra en la nube los productos que ya no
 * existen localmente (evita duplicados tras renombrar o eliminar productos).
 */
export async function pushAllCatalogo() {
  await ensureCloudSession();
  const local = useCuadreStore.getState().catalogo;
  await upsertCatalogItems(local);
  const { data: remote, error } = await (supabase as any).from("catalogo").select("id");
  if (error) throw error;
  const localIds = new Set(local.map((c) => c.id));
  const sobrantes = (remote ?? []).map((r: any) => r.id).filter((id: string) => !localIds.has(id));
  if (sobrantes.length > 0) {
    const { error: delError } = await (supabase as any)
      .from("catalogo")
      .delete()
      .in("id", sobrantes);
    if (delError) throw delError;
  }
}
