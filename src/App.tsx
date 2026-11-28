import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InstallPrompt from "@/components/InstallPrompt";
import PWAUpdateManager from "@/components/PWAUpdateManager";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import AppLayout from "./components/AppLayout";
import Index from "./pages/Index";
import Cuadre from "./pages/Cuadre";
import Historial from "./pages/Historial";
import SalarioHistorico from "./pages/SalarioHistorico";
import CajaSobrantes from "./pages/CajaSobrantes";
import Calendario from "./pages/Calendario";
import Reportes from "./pages/Reportes";
import Productos from "./pages/Productos";
import Usuarios from "./pages/Usuarios";
import Ajustes from "./pages/Ajustes";
import Notificaciones from "./pages/Notificaciones";
import Almacen from "./pages/Almacen";
import Cobrar from "./pages/Cobrar";
import ClienteDetalle from "./pages/ClienteDetalle";
import Abonar from "./pages/Abonar";
import Buscar from "./pages/Buscar";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import { usePinStore } from "@/store/pinStore";

const queryClient = new QueryClient();

function RequireAuth({ children }: { children: JSX.Element }) {
  const currentUserId = usePinStore((s) => s.currentUserId);
  useEffect(() => {
    if (!currentUserId) return;
    const user = usePinStore.getState().users.find(u => u.id === currentUserId);
    const idle = (user?.role === "dependiente" ? 60 : 30) * 60_000;
    const max = (user?.role === "dependiente" ? 24 : 12) * 60 * 60_000;
    const key = "alfaro-session-clock:" + currentUserId;
    let clock = { start: Date.now(), last: Date.now() };
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) clock = JSON.parse(raw);
    } catch { /* storage unavailable */ }
    const save = () => { try { sessionStorage.setItem(key, JSON.stringify(clock)); } catch {} };
    const check = () => {
      const now = Date.now();
      if (now - clock.last >= idle || now - clock.start >= max) {
        try { sessionStorage.removeItem(key); } catch {}
        usePinStore.getState().logout();
        queryClient.clear();
        return false;
      }
      return true;
    };
    const activity = () => {
      if (!check()) return;
      clock.last = Date.now();
      save();
    };
    save();
    check();
    const events = ["pointerdown", "keydown", "touchstart"];
    events.forEach(event => window.addEventListener(event, activity, { passive: true }));
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 1000);
    return () => {
      window.clearInterval(timer);
      events.forEach(event => window.removeEventListener(event, activity));
      document.removeEventListener("visibilitychange", check);
      if (!usePinStore.getState().currentUserId) {
        try { sessionStorage.removeItem(key); } catch {}
      }
    };
  }, [currentUserId]);
  if (!currentUserId) return <Navigate to="/auth" replace />;
  return children;
}

function RequireRole({
  allow,
  children,
}: {
  allow: Array<"admin" | "duena" | "dependiente">;
  children: JSX.Element;
}) {
  const { users, currentUserId } = usePinStore();
  const u = users.find((x) => x.id === currentUserId);
  if (!u || !allow.includes(u.role)) return <Navigate to="/" replace />;
  return children;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <InstallPrompt />
      <PWAUpdateManager />
      <BrowserRouter>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route path="/" element={<Index />} />
            <Route
              path="/cuadre/:step"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Cuadre />
                </RequireRole>
              }
            />
            <Route
              path="/historial"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Historial />
                </RequireRole>
              }
            />
            <Route
              path="/historial/:cuadreId/salario"
              element={<RequireRole allow={["admin", "duena"]}><SalarioHistorico /></RequireRole>}
            />
            <Route
              path="/caja-sobrantes"
              element={<RequireRole allow={["admin", "duena"]}><CajaSobrantes /></RequireRole>}
            />
            <Route
              path="/calendario"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Calendario />
                </RequireRole>
              }
            />
            <Route path="/buscar" element={<Buscar />} />
            <Route path="/notificaciones" element={<Notificaciones />} />
            <Route
              path="/reportes"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Reportes />
                </RequireRole>
              }
            />
            <Route
              path="/productos"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Productos />
                </RequireRole>
              }
            />
            <Route
              path="/usuarios"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Usuarios />
                </RequireRole>
              }
            />
            <Route
              path="/ajustes"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Ajustes />
                </RequireRole>
              }
            />
            <Route
              path="/almacen"
              element={
                <RequireRole allow={["admin", "duena"]}>
                  <Almacen />
                </RequireRole>
              }
            />
            <Route
              path="/cobrar"
              element={
                <RequireRole allow={["admin", "duena", "dependiente"]}>
                  <Cobrar />
                </RequireRole>
              }
            />
            <Route
              path="/cobrar/clientes/:id"
              element={
                <RequireRole allow={["admin", "duena", "dependiente"]}>
                  <ClienteDetalle />
                </RequireRole>
              }
            />
            <Route
              path="/cobrar/clientes/:id/abonar"
              element={
                <RequireRole allow={["admin", "duena", "dependiente"]}>
                  <Abonar />
                </RequireRole>
              }
            />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
