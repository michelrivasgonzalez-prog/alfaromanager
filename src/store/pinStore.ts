import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useCuadreStore, seleccionarCacheCuadre } from "./cuadreStore";
import { sessionIsValid, type SessionClock } from "@/lib/sessionClock";
import { PIN_UNIFICADO_ACTIVO, iniciarSesionUnificada, directorioUnificado, cerrarSesionUnificada, sesionUnificadaActual, gestionarUsuarioUnificado } from "@/lib/sesionUnificada";

export type PinRole = "admin" | "duena" | "dependiente";

export type PinUser = {
  id: string;
  nombre: string;
  role: PinRole;
  pinHash: string;
  recoveryEmail?: string;
};

async function sha256(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function hashPin(pin: string, salt: string) {
  return sha256(`alfaro::${salt}::${pin}`);
}

interface PinState {
  users: PinUser[];
  currentUserId: string | null;
  sessionClock: SessionClock | null;
  recordActivity: () => void;
  createUser: (data: { nombre: string; role: PinRole; pin: string; recoveryEmail?: string }) => Promise<PinUser>;
  updatePin: (id: string, newPin: string) => Promise<boolean>;
  updateUser: (id: string, patch: Partial<Omit<PinUser, "id" | "pinHash">>) => void;
  removeUser: (id: string) => void;
  login: (pin: string) => Promise<PinUser | null>;
  activarPerfilVerificado: (id: string, rol: "admin" | "duena") => PinUser | null;
  logout: () => void;
}

const applyRole = (role: PinRole | null) => {
  // La dueña tiene los mismos privilegios que un admin.
  useCuadreStore
    .getState()
    .setRole(role === "admin" || role === "duena" ? "admin" : "dependiente");
};

export const usePinStore = create<PinState>()(
  persist(
    (set, get) => {
      const activar = (u: PinUser) => {
        const now = Date.now();
        set({ currentUserId: u.id, sessionClock: { start: now, last: now } });
        applyRole(u.role);
        import("@/lib/sync").then((m) => m.fullSync(u.role)).catch(console.warn);
        return u;
      };

      return {
        users: [],
        currentUserId: null,
        sessionClock: null,
        recordActivity: () => {
          const { currentUserId, sessionClock, users } = get();
          const now = Date.now();
          const role = users.find(u => u.id === currentUserId)?.role;
          if (!currentUserId || !sessionIsValid(sessionClock, role, now)) {
            get().logout();
            return;
          }
          if (sessionClock && now - sessionClock.last >= 1000) {
            set({ sessionClock: { ...sessionClock, last: now } });
          }
        },

        createUser: async ({ nombre, role, pin, recoveryEmail }) => {
          if (PIN_UNIFICADO_ACTIVO) {
            const profile = await gestionarUsuarioUnificado("crear", crypto.randomUUID(), { nombre, role, pin });
            const user = { ...profile, pinHash: "" };
            set(s => ({ users: [...s.users, user] }));
            return user;
          }
          const id = crypto.randomUUID();
          const pinHash = await hashPin(pin, id);
          const user: PinUser = { id, nombre, role, pinHash, recoveryEmail };
          set((s) => ({ users: [...s.users, user] }));
          return user;
        },

        updatePin: async (id, newPin) => {
          if (PIN_UNIFICADO_ACTIVO) {
            await gestionarUsuarioUnificado("pin", id, { pin: newPin });
            if (get().currentUserId === id) get().logout();
            return true;
          }
          const u = get().users.find((x) => x.id === id);
          if (!u) return false;
          const pinHash = await hashPin(newPin, id);
          set((s) => ({ users: s.users.map((x) => (x.id === id ? { ...x, pinHash } : x)) }));
          return true;
        },

        updateUser: (id, patch) =>
          set((s) => ({ users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)) })),

        removeUser: (id) => {
          if (get().currentUserId === id) get().logout();
          set((s) => ({ users: s.users.filter((u) => u.id !== id) }));
        },

        login: async (pin) => {
          if (PIN_UNIFICADO_ACTIVO) {
            const s = await iniciarSesionUnificada(pin);
            try {
              const directory = (await directorioUnificado()).map(p => ({ ...p, pinHash: "" }));
              const u = directory.find(p => p.id === s.usuario_id && p.role === s.rol);
              if (!u || sesionUnificadaActual()?.token !== s.token) throw new Error("Perfil no disponible.");
              await seleccionarCacheCuadre(u.id);
              if (sesionUnificadaActual()?.token !== s.token) throw new Error("La sesión cambió.");
              set({ users: directory });
              return activar(u);
            } catch (e) {
              if (sesionUnificadaActual()?.token === s.token) await cerrarSesionUnificada();
              throw e;
            }
          }
          for (const u of get().users) {
            const h = await hashPin(pin, u.id);
            if (h === u.pinHash) {
              const sesion = activar(u);
              // Misma validación por PIN para abrir la sesión operativa protegida.
              void import("@/lib/turnosOperativos")
                .then((m) => m.iniciarSesionTurnos(u.id, pin))
                .catch((e) => console.warn("Control de turnos: verificación pendiente", e));
              void import("@/lib/notificaciones")
                .then((m) => m.iniciarNotificacionesConPin(u.id, pin))
                .catch((e) => console.warn("Notificaciones no disponibles:", e));
              return sesion;
            }
          }
          return null;
        },

        activarPerfilVerificado: (id, rol) => {
          if (PIN_UNIFICADO_ACTIVO) return null;
          const perfil = get().users.find((u) => u.id === id && u.role === rol);
          return perfil ? activar(perfil) : null;
        },

        logout: () => {
          if (PIN_UNIFICADO_ACTIVO) {
            void cerrarSesionUnificada().catch(console.warn);
            void seleccionarCacheCuadre(null).catch(console.warn);
          }
          void import("@/lib/turnosOperativos").then((m) => m.limpiarSesionTurnos()).catch(console.warn);
          // No dejar suscripciones del usuario anterior activas en el mismo equipo.
          void import("@/lib/notificaciones")
            .then((m) => m.cerrarSesionNotificaciones())
            .catch(console.warn);
          set({ currentUserId: null, sessionClock: null });
          applyRole(null);
        },
      };
    },
    {
      name: PIN_UNIFICADO_ACTIVO ? "alfarocafe-pin-unificado" : "alfarocafe-pin",
      onRehydrateStorage: () => (state) => {
        if (state?.currentUserId) {
          const u = state.users.find((x) => x.id === state.currentUserId);
          if (!sessionIsValid(state.sessionClock, u?.role) || (PIN_UNIFICADO_ACTIVO && sesionUnificadaActual(u?.id)?.rol !== u?.role)) state.logout();
          else if (PIN_UNIFICADO_ACTIVO) {
            void seleccionarCacheCuadre(u!.id).then(() => {
              if (usePinStore.getState().currentUserId === u!.id) applyRole(u!.role);
            }).catch(() => usePinStore.getState().logout());
          } else applyRole(u?.role ?? null);
        } else {
          applyRole(null);
        }
      },
    }
  )
);

export const useCurrentPinUser = (): PinUser | null => {
  const { users, currentUserId } = usePinStore();
  return users.find((u) => u.id === currentUserId) ?? null;
};
