import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), cloud: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/lib/cloudBootstrap", () => ({ ensureCloudSession: mocks.cloud }));

const profile = () => ({
  token: "a".repeat(64), usuario_id: "perfil-a", rol: "admin" as const,
  nombre: "Perfil de prueba", vence: new Date(Date.now() + 3600000).toISOString(),
});

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_ALFARO_PIN_UNIFICADO", "true");
  sessionStorage.clear();
  localStorage.clear();
  mocks.rpc.mockReset();
  mocks.cloud.mockReset().mockResolvedValue(true);
});
afterEach(() => vi.unstubAllEnvs());

describe("Sesión unificada", () => {
  it("no activa una sesión si el servidor rechaza el PIN", async () => {
    mocks.rpc.mockResolvedValue({ data: { error: "PIN incorrecto" }, error: null });
    const m = await import("./sesionUnificada");
    await expect(m.iniciarSesionUnificada("123456")).rejects.toThrow("PIN incorrecto");
    expect(m.sesionUnificadaActual()).toBeNull();
  });
  it("reutiliza el token verificado y no autoriza otro perfil", async () => {
    const s = profile();
    mocks.rpc.mockResolvedValueOnce({ data: s, error: null }).mockResolvedValueOnce({ data: true, error: null });
    const m = await import("./sesionUnificada");
    await m.iniciarSesionUnificada("123456");
    expect(m.sesionUnificadaActual("perfil-a")?.token).toBe(s.token);
    expect(m.sesionUnificadaActual("perfil-b")).toBeNull();
    expect(await m.comprobarSesionUnificada()).toBe(true);
    expect(mocks.rpc).toHaveBeenLastCalledWith("alfaro_comprobar_sesion", { token: s.token });
  });
  it("usa la renovación explícita solo cuando se solicita", async () => {
    const s = profile();
    mocks.rpc.mockResolvedValueOnce({ data: s, error: null }).mockResolvedValueOnce({ data: true, error: null });
    const m = await import("./sesionUnificada");
    await m.iniciarSesionUnificada("123456");
    await m.comprobarSesionUnificada(true);
    expect(mocks.rpc).toHaveBeenLastCalledWith("alfaro_renovar_actividad", { token: s.token });
  });
  it("no activa un login que terminó después de cerrar sesión", async () => {
    const s = profile();
    let resolver!: (value: any) => void;
    mocks.rpc.mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }))
      .mockResolvedValueOnce({ data: null, error: null });
    const m = await import("./sesionUnificada");
    const pending = m.iniciarSesionUnificada("123456");
    await Promise.resolve();
    await m.cerrarSesionUnificada();
    resolver({ data: s, error: null });
    await expect(pending).rejects.toThrow("La sesión cambió");
    expect(m.sesionUnificadaActual()).toBeNull();
    expect(mocks.rpc).toHaveBeenLastCalledWith("alfaro_cerrar_sesion", { token: s.token });
  });
  it("no inicia una sesión local alternativa sin red", async () => {
    mocks.cloud.mockResolvedValue(false);
    const m = await import("./sesionUnificada");
    await expect(m.iniciarSesionUnificada("123456")).rejects.toThrow("No se pudo verificar la sesión con el servidor. Revisa la conexión e inténtalo de nuevo en un minuto.");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(m.sesionUnificadaActual()).toBeNull();
  });
  it("separa los datos locales por perfil y conserva el almacén anterior", async () => {
    localStorage.setItem("alfarocafe-store", "legacy-preserved");
    const { useCuadreStore, seleccionarCacheCuadre } = await import("../store/cuadreStore");
    await seleccionarCacheCuadre("a");
    useCuadreStore.setState({ catalogo: [{ id: "p", nombre: "Producto", precio: 10, costo: 4 }] });
    await seleccionarCacheCuadre("b");
    expect(useCuadreStore.getState().catalogo).toEqual([]);
    await seleccionarCacheCuadre("a");
    expect(useCuadreStore.getState().catalogo[0]?.nombre).toBe("Producto");
    await seleccionarCacheCuadre(null);
    expect(useCuadreStore.getState().catalogo).toEqual([]);
    expect(localStorage.getItem("alfarocafe-store")).toBe("legacy-preserved");
  });
});
