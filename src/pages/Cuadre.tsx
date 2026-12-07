import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  Pencil,
  Plus,
  Trash2,
  CalendarIcon,
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Wallet,
  TrendingUp,
  TrendingDown,
  Coffee,
  Store,
  Lock,
  LockOpen,
  Search,
  ChevronDown,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import StepShell from "@/components/cuadre/StepShell";
import FondoParaFaltante from "@/components/cuadre/FondoParaFaltante";
import { cerrarCuadreConFondo, montoCaja } from "@/lib/cajaSobrantes";
import { NumberInput } from "@/components/NumberInput";
import {
  DENOMINACIONES,
  type Cuadre as DatosCuadre,
  Gasto,
  GastoItem,
  GastoCategoria,
  catLabel,
  PUNTOS,
  PuntoVenta,
  SALARIO_MODOS,
  SalarioModo,
  calcCuadre,
  esTurnoFondoSobrantes,
  calcProducto,
  sugerirPagoSalario,
  totalDivisas,
  totalRecogidas,
  useCuadreStore,
  puntoHabitual,
  borradorCuadreProtegido,
  conservarCuadreParaCerrar,
  limpiarMarcaCierrePendiente,
} from "@/store/cuadreStore";
import { generarPDF } from "@/lib/pdf";
import { productosSinCosto } from "@/lib/costosCuadre";
import { formatGastoDetalle, gastoLineas, ordenarGastos } from "@/lib/dias";
import {
  listClientes,
  upsertCliente,
  crearDeuda,
  listDeudas,
  cerrarCuadreConAbono,
  fmt as formatoCUP,
  normalizarDependiente,
  type Cliente,
  type Deuda,
} from "@/lib/cobrar";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { marcarPrecuadreConciliado } from "@/lib/turnos";
import { useAuth } from "@/hooks/useAuth";
import { useControlTurnos } from "@/hooks/useControlTurnos";
import { listarEntregasEfectivo, recogidaDesdeEntrega, codigoEntrega, fajosDuplicadosEnCuadres, cuadreQueUsoEntrega, formatoFechaEntrega } from "@/lib/entregasEfectivo";
import { PIN_UNIFICADO_ACTIVO, comprobarSesionUnificada } from "@/lib/sesionUnificada";
import { ensureCloudSession } from "@/lib/cloudBootstrap";
import { pushAllCatalogo, pushCuadre } from "@/lib/sync";
import { fmtDinero, fmtCant } from "@/lib/format";
import { compararCategorias, ordenarProductosCuadre, fechasRegistradasOtros } from "@/lib/cuadreVista";


const fmt = (n: number) => fmtDinero(n);
const n2 = (n: number) => fmtCant(n);



export default function Cuadre() {
  const { step } = useParams();
  const nav = useNavigate();
  const { activePunto, currents, startCuadre, setLastStep } = useCuadreStore();
  const current = currents[activePunto];
  const idx = Math.max(1, Math.min(10, Number(step) || 1));

  useEffect(() => {
    if (!current) startCuadre(activePunto);
  }, [current, activePunto, startCuadre]);

  useEffect(() => {
    setLastStep(activePunto, idx);
  }, [idx, activePunto, setLastStep]);

  if (!current) return null;

  switch (idx) {
    case 1: return <Step1 />;
    case 2: return <StepInventario field="inicio" title="Inventario inicial" />;
    case 3: return <Step4 />;
    case 4: return <StepInventario field="final" title="Inventario final" />;
    case 5: return <Step5 />;
    case 6: return <Step6 />;
    case 7: return <Step7 />;
    case 8: return <Step8 />;
    case 9: return <Step9 />;
    case 10: return <Step10 onClose={(cuadreId) => nav("/", { state: cuadreId ? { asignarTrasCierre: cuadreId } : null })} />;
  }
  return null;
}

/* ================== Step 1 ================== */
function Step1() {
  const {
    currents,
    activePunto,
    setActivePunto,
    startCuadre,
    updateCurrent,
    dependientes,
    history,
    settings,
  } = useCuadreStore();
  const [verTodos, setVerTodos] = useState(false);
  const [mostrarInactivos, setMostrarInactivos] = useState(false);
  const registrados = fechasRegistradasOtros(history,activePunto,currents[activePunto]?.id);
    const inactivos = settings.dependientesInactivos ?? [];
  const dependienteActual = currents[activePunto]?.dependiente;

  const dependientesList = [...dependientes]
    .filter((d) => {
      // Los inactivos solo aparecen cuando se solicita,
      // excepto si ya están seleccionados en un cuadre.
      if (
        inactivos.includes(d) &&
        !mostrarInactivos &&
        d !== dependienteActual
      ) {
        return false;
      }

      // Mantener el filtro de suplencias por punto de venta.
      if (verTodos || d === dependienteActual) return true;

      const p = puntoHabitual(d, settings, history);
      return !p || p === activePunto;
    })
    .sort((a, b) => a.localeCompare(b));
  const current = currents[activePunto];
  if (!current) return null;
  const days = current.diasTrabajados.map((d) => new Date(d));
  const fechasDuplicadas = days.some((d) => registrados.some((r) => r.toDateString() === d.toDateString()));
  const otherPunto: PuntoVenta = activePunto === "Cafetería" ? "Mipyme" : "Cafetería";
  const otherActive = !!currents[otherPunto];

  return (
    <StepShell onNextDisabled={!current.dependiente.trim() || days.length === 0 || fechasDuplicadas}>
      {/* Selector de punto de venta */}
      <div className="rounded-2xl border border-border bg-card p-3 shadow-soft">
        <Label className="text-xs uppercase tracking-widest text-muted-foreground">
          Punto de venta
        </Label>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {PUNTOS.map((p) => {
            const active = p === activePunto;
            const hasCuadre = !!currents[p];
            const Icon = p === "Cafetería" ? Coffee : Store;
            return (
              <button
                key={p}
                onClick={() => {
                  setActivePunto(p);
                  if (!currents[p]) startCuadre(p);
                }}
                className={cn(
                  "relative flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold transition-smooth",
                  active
                    ? "gradient-primary border-0 text-primary-foreground shadow-soft"
                    : "border-border bg-card text-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                {p}
                {hasCuadre && !active && (
                  <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-secondary ring-2 ring-card" />
                )}
              </button>
            );
          })}
        </div>
        {otherActive && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Tienes un cuadre abierto también en <strong>{otherPunto}</strong>. Puedes alternar
            entre ambos sin perder datos.
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-4">
        <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
            <Label>Nombre del dependiente</Label>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setVerTodos((v) => !v)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-smooth",
                  verTodos
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground"
                )}
              >
                {verTodos ? "Solo de " + activePunto : "Suplencia: ver todos"}
              </button>

              <button
                type="button"
                onClick={() => setMostrarInactivos((v) => !v)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-smooth",
                  mostrarInactivos
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-600"
                    : "border-border text-muted-foreground"
                )}
              >
                {mostrarInactivos
                  ? "Ocultar inactivos"
                  : "Mostrar inactivos"}
              </button>
            </div>
          </div>
          <Select
            value={current.dependiente}
            onValueChange={(v) => updateCurrent({ dependiente: v })}
          >
            <SelectTrigger className="h-12 rounded-xl">
              <SelectValue placeholder="Selecciona un dependiente" />
            </SelectTrigger>
            <SelectContent>
              {dependientesList.length === 0 && (
                <div className="px-3 py-2 text-xs text-muted-foreground">
                  Agrega dependientes en la sección Usuarios
                </div>
              )}
              {dependientesList.map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>Días trabajados</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "h-12 w-full justify-start rounded-xl text-left font-normal",
                  days.length === 0 && "text-muted-foreground"
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {days.length > 0
                  ? `${days.length} día(s) seleccionados`
                  : "Selecciona días"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="multiple"
                selected={days}
                onSelect={(d) =>
                  updateCurrent({
                    diasTrabajados: (d ?? [])
                      .slice()
                      .sort((a, b) => a.getTime() - b.getTime())
                      .map((x) => x.toISOString()),
                  })
                }
                className={cn("p-3 pointer-events-auto")}
                locale={es}
                modifiers={{ registrado: registrados }}
                modifiersClassNames={{
                  registrado: "relative after:absolute after:bottom-0.5 after:left-1/2 after:h-1 after:w-1 after:-translate-x-1/2 after:rounded-full after:bg-secondary bg-secondary/15 text-secondary font-semibold",
                }}
              />
              <div className="flex items-center gap-2 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-secondary" /> Días con cuadre en {activePunto}
              </div>
            </PopoverContent>
          </Popover>

          {(() => {
            const dup = days.filter((d) =>
              registrados.some((r) => r.toDateString() === d.toDateString())
            );
            return dup.length > 0 ? (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                Ya existe un cuadre en {activePunto} para:{" "}
                <strong>{dup.map((d) => format(d, "dd MMM", { locale: es })).join(", ")}</strong>
              </div>
            ) : null;
          })()}
          {days.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {days.map((d) => (
                <span
                  key={d.toISOString()}
                  className="rounded-full bg-secondary/10 px-2.5 py-1 text-xs font-medium text-secondary"
                >
                  {format(d, "dd MMM", { locale: es })}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </StepShell>
  );
}

/* ================== Step 2/4: inventario ================== */
function StepInventario({
  field,
  title,
}: {
  field: "inicio" | "final";
  title: string;
}) {
  const {
    currents,
    activePunto,
    updateProducto,
    removeProducto,
    history,
    importarFinales,
    desbloquearProducto,
  } = useCuadreStore();

  const current = currents[activePunto];
  const [unlockId, setUnlockId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [unlockNote, setUnlockNote] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  if (!current) return null;

  const previos = useMemo(() => {
  const fT = (h: any) => h.diasTrabajados?.[h.diasTrabajados.length - 1] ?? h.fecha;
  return [...history]
    .filter((h) => h.puntoVenta === activePunto)
    .sort((a, b) => new Date(fT(b)).getTime() - new Date(fT(a)).getTime());
}, [history, activePunto]);
  const isInicio = field === "inicio";
  const productoUnlock = current.productos.find((p) => p.id === unlockId);

  const q = busqueda.trim().toLowerCase();
  // En el inventario final no tiene sentido mostrar productos sin existencia
  // (inicio + entradas − traslados = 0).
  const base = ordenarProductosCuadre(isInicio
    ? current.productos
    : current.productos.filter((p) => calcProducto(p).total !== 0));
  const visibles = q
    ? base.filter(
        (p) =>
          p.nombre.toLowerCase().includes(q) ||
          (p.categoria ?? "").toLowerCase().includes(q)
      )
    : base;

  const focusNext = (currentId: string) => {
    const ids = visibles
      .filter((p) => !(isInicio && p.bloqueado))
      .map((p) => p.id);
    const idx = ids.indexOf(currentId);
    const nextId = ids[idx + 1];
    if (nextId) {
      const next = inputRefs.current[nextId];
      next?.focus();
      next?.select?.();
    }
  };

  return (
    <StepShell title={title}>
      {field === "inicio" && previos.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-3 shadow-soft space-y-2">
          <Label className="text-xs uppercase tracking-widest text-muted-foreground">
            Importar finales del turno anterior
          </Label>
          <Select
            value={current.importadoDe ?? undefined}
            onValueChange={(v) => {
              importarFinales(v);
              toast.success("Inicios cargados desde el turno seleccionado");
            }}
          >
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="Selecciona un turno previo" />
            </SelectTrigger>
            <SelectContent>
              {previos.map((h) => {
                const dia = h.diasTrabajados?.[h.diasTrabajados.length - 1] ?? h.fecha;
                return (
                  <SelectItem key={h.id} value={h.id}>
                    {h.dependiente || "Sin nombre"}, {format(new Date(dia), "dd 'de' MMMM 'de' yyyy", { locale: es })}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            Copia los finales del turno elegido como inicios de este cuadre.
          </p>
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar producto…"
          className="h-11 rounded-xl pl-9"
        />
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-muted/60">
            <tr className="text-left">
              <th className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Producto
              </th>
              <th className="px-3 py-1 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Cantidad
              </th>
              <th className="px-2 py-1 w-20"></th>
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">
                  Sin resultados
                </td>
              </tr>
            )}
            {visibles.map((p) => (
              <tr key={p.id} className="border-t border-border">
                <td className="px-3 py-1.5 font-medium min-w-[11rem] leading-tight">
                  <div className="flex items-center gap-2">
                    {isInicio && p.bloqueado && (
                      <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                    {editingName === p.id && !(isInicio && p.bloqueado) ? (
                      <Input
                        autoFocus
                        defaultValue={p.nombre}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v) updateProducto(p.id, { nombre: v });
                          setEditingName(null);
                        }}
                        className="h-8 rounded-lg"
                      />
                    ) : (
                      <span
                        className={cn(
                          !(isInicio && p.bloqueado) &&
                            "cursor-pointer underline-offset-2 hover:underline"
                        )}
                        onClick={() => {
                          if (!(isInicio && p.bloqueado)) setEditingName(p.id);
                        }}
                      >
                        {p.nombre}
                      </span>
                    )}
                  </div>
                  {isInicio && p.notaDesbloqueo && (
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      Nota: {p.notaDesbloqueo}
                    </div>
                  )}
                </td>
                <td className="px-3 py-1 text-right">
                  {!isInicio && (
                    <div className="text-[10px] text-muted-foreground leading-tight">
                      Existencia previa: <span className="font-semibold tabular-nums">{fmtCant(calcProducto(p).total)}</span>
                    </div>
                  )}
                  {isInicio && p.bloqueado ? (
                    <span className="font-mono tabular-nums text-muted-foreground">{p[field]}</span>
                  ) : (
                    <NumberInput
                      value={p[field]}
                      onChange={(v) => updateProducto(p.id, { [field]: v } as any)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          focusNext(p.id);
                        }
                      }}
                      ref={(el) => {
                        inputRefs.current[p.id] = el;
                      }}
                      className="ml-auto h-9 w-24 rounded-lg text-right"
                    />
                  )}
                </td>
                <td className="px-2 py-1 text-right">
                  <div className="flex items-center justify-end gap-0.5">
                    {isInicio && p.bloqueado ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg"
                        title="Desbloquear (requiere nota)"
                        onClick={() => {
                          setUnlockId(p.id);
                          setUnlockNote("");
                        }}
                      >
                        <Lock className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg"
                        title="Cambiar nombre"
                        onClick={() => setEditingName(p.id)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-lg text-destructive"
                      title="Eliminar producto de este cuadre"
                      onClick={() => {
                        if (!confirm(`¿Eliminar "${p.nombre}" de este cuadre?`)) return;
                        removeProducto(p.id);
                        toast.success("Producto eliminado");
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}

          </tbody>
        </table>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Pulsa el botón "Siguiente" del teclado para avanzar de producto en producto.
      </p>

      <Dialog
        open={!!unlockId}
        onOpenChange={(o) => {
          if (!o) {
            setUnlockId(null);
            setUnlockNote("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LockOpen className="h-4 w-4" /> Desbloquear inicio
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Producto: <strong>{productoUnlock?.nombre}</strong>
            </p>
            <Label className="text-xs">Nota (obligatoria)</Label>
            <Textarea
              value={unlockNote}
              onChange={(e) => setUnlockNote(e.target.value)}
              placeholder="Motivo del cambio (ej. error de conteo del turno anterior)"
              className="min-h-[80px] rounded-xl"
            />
            <p className="text-[11px] text-muted-foreground">
              La nota se anexará en el resumen y en el PDF del IPV.
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setUnlockId(null);
                setUnlockNote("");
              }}
            >
              Cancelar
            </Button>
            <Button
              disabled={!unlockNote.trim()}
              onClick={() => {
                if (!unlockId) return;
                desbloquearProducto(unlockId, unlockNote.trim());
                toast.success("Producto desbloqueado");
                setUnlockId(null);
                setUnlockNote("");
              }}
            >
              Desbloquear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </StepShell>
  );
}

/* ================== Step 3: entradas y traslados ================== */
function Step4() {
  const {
    currents,
    activePunto,
    updateProducto,
    addProducto,
    removeProducto,
    role,
    settings,
  } = useCuadreStore();
  const current = currents[activePunto];
  const [productoId, setProductoId] = useState("");
  const [tipo, setTipo] = useState<"entrada" | "traslado">("entrada");
  const [cantidad, setCantidad] = useState(0);
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [nuevo, setNuevo] = useState({
    nombre: "",
    precio: 0,
    costo: 0,
    categoria: "",
    cantidad: 0,
  });
  const [editingName, setEditingName] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  if (!current) return null;

  const categorias = settings.categorias ?? [];
  const q = busqueda.trim().toLowerCase();
  const visibles = q
    ? current.productos.filter(
        (p) =>
          p.nombre.toLowerCase().includes(q) ||
          (p.categoria ?? "").toLowerCase().includes(q)
      )
    : current.productos;

  const gruposVisibles = Array.from(visibles.reduce((map, p) => {
    const categoria = p.categoria?.trim() || "Sin categoría";
    const productos = map.get(categoria) ?? [];
    productos.push(p);
    map.set(categoria, productos);
    return map;
  }, new Map<string, typeof visibles>()).entries())
    .sort((a, b) => compararCategorias(a[0], b[0]));

  const aplicar = () => {
    if (!productoId || !cantidad) return;
    const p = current.productos.find((x) => x.id === productoId);
    if (!p) return;
    if (tipo === "entrada") updateProducto(p.id, { entradas: p.entradas + cantidad });
    else updateProducto(p.id, { traslados: p.traslados + cantidad });
    setCantidad(0);
    toast.success(`${tipo === "entrada" ? "Entrada" : "Traslado"} registrado`);
  };

  const crearProducto = () => {
    const nombre = nuevo.nombre.trim();
    if (!nombre) {
      toast.error("Escribe el nombre del producto");
      return;
    }
    addProducto({
      nombre,
      inicio: 0,
      entradas: nuevo.cantidad,
      traslados: 0,
      final: 0,
      precio: nuevo.precio,
      costo: nuevo.costo,
      categoria: nuevo.categoria || undefined,
    });
    setNuevo({ nombre: "", precio: 0, costo: 0, categoria: "", cantidad: 0 });
    setNuevoOpen(false);
    toast.success("Producto agregado a este cuadre");
  };

  return (
    <StepShell>
      {role === "admin" && (
        <Button
          variant="outline"
          className="h-11 w-full rounded-xl"
          onClick={() => setNuevoOpen(true)}
        >
          <Plus className="mr-2 h-4 w-4" /> Agregar producto
        </Button>
      )}
      <div className="alfaro-surface space-y-3 p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant={tipo === "entrada" ? "default" : "outline"}
            onClick={() => setTipo("entrada")}
            className={cn(
              "h-11 rounded-xl",
              tipo === "entrada" && "gradient-emerald text-secondary-foreground border-0"
            )}
          >
            Entrada
          </Button>
          <Button
            variant={tipo === "traslado" ? "default" : "outline"}
            onClick={() => setTipo("traslado")}
            className={cn(
              "h-11 rounded-xl",
              tipo === "traslado" && "gradient-primary text-primary-foreground border-0"
            )}
          >
            Traslado
          </Button>
        </div>
        <div className="space-y-2">
          <Label>Producto</Label>
          <Select value={productoId} onValueChange={setProductoId}>
            <SelectTrigger className="h-12 rounded-xl">
              <SelectValue placeholder="Selecciona producto" />
            </SelectTrigger>
            <SelectContent>
              {current.productos.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Cantidad</Label>
          <NumberInput
            value={cantidad}
            onChange={setCantidad}
            className="h-12 rounded-xl"
          />
        </div>
        <Button
          onClick={aplicar}
          className="h-11 w-full rounded-xl gradient-emerald text-secondary-foreground"
        >
          <Plus className="mr-2 h-4 w-4" /> Registrar movimiento
        </Button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar producto…"
          className="h-11 rounded-xl pl-9"
        />
      </div>
      <div className="relative isolate overflow-x-auto rounded-xl border border-border bg-card" aria-label="Movimientos, precios y costos por producto" tabIndex={0}>
        <table className="w-full min-w-[590px] border-separate border-spacing-0 text-xs">
          <thead className="bg-muted text-muted-foreground"><tr>
            <th className="sticky left-0 z-10 bg-muted px-2 py-2 text-left">Producto</th>
            {["Entradas", "Traslados", "Precio venta", "Costo"].map(h => <th key={h} className="px-1 py-2 text-right">{h}</th>)}
            <th className="px-1"><span className="sr-only">Eliminar</span></th>
          </tr></thead>
          <tbody>
            {!visibles.length && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Sin resultados</td></tr>}
            {gruposVisibles.map(([categoria, productos]) => <Fragment key={categoria}>
              <tr className="bg-muted/60"><th className="sticky left-0 bg-muted px-2 py-1.5 text-left">{categoria}</th><td colSpan={5}/></tr>
              {ordenarProductosCuadre(productos).map(p => <tr key={p.id} className="[&>td]:border-t [&>td]:border-border">
                <td className="sticky left-0 z-[1] min-w-[135px] max-w-[150px] bg-card px-2 py-1 font-medium shadow-[2px_0_4px_rgba(0,0,0,.07)]">
                  {editingName === p.id ? <Input autoFocus defaultValue={p.nombre} onBlur={e => { const nombre = e.target.value.trim(); if (nombre) updateProducto(p.id,{nombre}); setEditingName(null); }} className="h-8 text-xs"/> :
                    <button type="button" onClick={() => setEditingName(p.id)} className="text-left leading-tight hover:underline">{p.nombre}</button>}
                </td>
                {(["entradas","traslados","precio","costo"] as const).map((campo) => <td key={campo} className="px-1 py-1">
                  <NumberInput aria-label={campo + " " + p.nombre} value={p[campo]} onChange={v => updateProducto(p.id,{[campo]:v})} className="ml-auto h-9 w-[90px] rounded-md text-right text-sm tabular-nums"/>
                </td>)}
                <td className="px-1"><Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label={"Eliminar " + p.nombre} onClick={() => { if (confirm("¿Eliminar " + p.nombre + " de este cuadre?")) { removeProducto(p.id); toast.success("Producto eliminado"); } }}><Trash2 className="h-4 w-4"/></Button></td>
              </tr>)}
            </Fragment>)}
          </tbody>
        </table>
      </div>
      <p className="text-center text-[11px] text-muted-foreground">Desliza horizontalmente para ver todos los campos.</p>

      <Dialog open={nuevoOpen} onOpenChange={setNuevoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo producto</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Nombre</Label>
              <Input
                value={nuevo.nombre}
                onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })}
                className="h-11 rounded-xl"
                placeholder="Ej. Refresco de cola"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Precio venta</Label>
                <NumberInput
                  value={nuevo.precio}
                  onChange={(v) => setNuevo({ ...nuevo, precio: v })}
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Costo</Label>
                <NumberInput
                  value={nuevo.costo}
                  onChange={(v) => setNuevo({ ...nuevo, costo: v })}
                  className="h-11 rounded-xl"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Categoría</Label>
              {categorias.length > 0 ? (
                <Select
                  value={nuevo.categoria}
                  onValueChange={(v) => setNuevo({ ...nuevo, categoria: v })}
                >
                  <SelectTrigger className="h-11 rounded-xl">
                    <SelectValue placeholder="Sin categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    {categorias.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={nuevo.categoria}
                  onChange={(e) => setNuevo({ ...nuevo, categoria: e.target.value })}
                  className="h-11 rounded-xl"
                  placeholder="Gestiona categorías en Ajustes"
                />
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Entrada inicial (opcional)</Label>
              <NumberInput
                value={nuevo.cantidad}
                onChange={(v) => setNuevo({ ...nuevo, cantidad: v })}
                className="h-11 rounded-xl"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={crearProducto}
              className="h-11 w-full rounded-xl gradient-emerald text-secondary-foreground"
            >
              Agregar producto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </StepShell>
  );

}

/* ================== Step 5: Resultados ================== */
function Step5() {
  const { currents, activePunto, updateProducto, syncProductoToCatalog, role, catalogo } =
    useCuadreStore();
  const refCat = (nombre: string) => {
    const k = nombre.trim().toLowerCase();
    return catalogo.find(
      (x) => (x.punto ?? "Cafetería") === activePunto && x.nombre.trim().toLowerCase() === k
    );
  };
  const current = currents[activePunto];
  const [mixtoId, setMixtoId] = useState<string | null>(null);
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({});
  const toggleExpandido = (id: string) =>
    setExpandidos((s) => ({ ...s, [id]: !s[id] }));
  if (!current) return null;
  const isAdmin = role === "admin";
  const totalImporte = current.productos.reduce(
    (s, p) => s + calcProducto(p).importe,
    0
  );
  const totalGanancia = current.productos.reduce(
    (s, p) => s + calcProducto(p).ganancia,
    0
  );

  // Validaciones de avance:
  // 1) Final no puede ser mayor que Total (inicio + entradas - traslados)
  // 2) Si hubo ventas (venta > 0), debe existir precio y costo > 0
  const errores = current.productos
    .map((p) => {
      const c = calcProducto(p);
      const errs: string[] = [];
      if (p.final > c.total) errs.push("Final mayor al Total");
      if (c.venta > 0 && (!p.precio || p.precio <= 0))
        errs.push("Falta precio de venta");
      if (c.mixto && c.resto < 0)
        errs.push("Los precios mixtos superan las unidades vendidas");
      return errs.length ? { nombre: p.nombre, errs } : null;
    })
    .filter(Boolean) as { nombre: string; errs: string[] }[];
  const hayErrores = errores.length > 0;
  const sinCosto = current.productos.filter(
    (p) => calcProducto(p).venta > 0 && (!p.costo || p.costo <= 0)
  );

  // Se ocultan los productos sin existencia (inicio, entradas y total en 0)
  // para reducir ruido visual y no ocuparlos en el PDF.
  const visibles = current.productos.filter((p) => {
    const c = calcProducto(p);
    return !(
      Number(p.inicio) === 0 &&
      Number(p.entradas) === 0 &&
      Number(c.total) === 0
    );
  });
  const ocultos = current.productos.length - visibles.length;


  return (
    <StepShell onNextDisabled={hayErrores}>
      {hayErrores && (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          <div className="mb-1 flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4" /> Corrige antes de continuar
          </div>
          <ul className="list-disc space-y-0.5 pl-5">
            {errores.map((e) => (
              <li key={e.nombre}>
                <strong>{e.nombre}:</strong> {e.errs.join(", ")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {sinCosto.length > 0 && (
        <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-3 text-xs dark:bg-amber-950/30">
          <div className="mb-1 flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4" /> Faltan precios de costo ({sinCosto.length})
          </div>
          Puedes seguir hasta el salario, pero no podrás finalizar el turno sin ponerlos:{" "}
          {sinCosto.map((p) => p.nombre).join(", ")}.
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <SummaryTile label="Venta total" value={fmt(totalImporte)} accent="emerald" />
        {isAdmin ? (
          <SummaryTile label="Ganancia" value={fmt(totalGanancia)} accent="primary" />
        ) : (
          <SummaryTile
            label="Unidades vendidas"
            value={String(
              current.productos.reduce((s, p) => s + calcProducto(p).venta, 0)
            )}
            accent="primary"
          />
        )}
      </div>

      {/* Vista móvil: la tabla completa continúa en escritorio sin cambios contables. */}
      <p className="text-xs text-muted-foreground">Desliza horizontalmente. La columna Producto permanece fija.</p>
      <div tabIndex={0} aria-label="Resultados del cuadre, tabla desplazable" className="relative isolate max-h-[65dvh] overflow-auto rounded-xl border border-border bg-card shadow-soft">
        <table className="w-full min-w-[920px] border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-20 bg-muted text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="sticky left-0 z-30 bg-muted px-2 py-2 text-left">Producto</th>
              <th className="px-2 py-1 text-right">Inicio</th>
              <th className="px-2 py-1 text-right">Entradas</th>
              <th className="px-2 py-1 text-right">Traslados</th>
              <th className="px-2 py-1 text-right">Total</th>
              <th className="px-2 py-1 text-right">Final</th>
              <th className="px-2 py-1 text-right">Venta</th>
              {isAdmin && <th className="px-2 py-1 text-right">Precio</th>}
              <th className="px-2 py-1 text-right">Importe</th>
              {isAdmin && <th className="px-2 py-1 text-right">Costo</th>}
              {isAdmin && <th className="px-2 py-1 text-right">Ganancia</th>}
            </tr>
          </thead>
          <tbody>
            {ordenarProductosCuadre(visibles).map((p, idx, ordenados) => {

              const c = calcProducto(p);
              const tramos = (p.tramos ?? []).filter((t) => Number(t.cantidad) > 0);
              const abierto = !!expandidos[p.id];
              return (
                <Fragment key={p.id}>
                {(idx === 0 || ordenados[idx - 1].categoria !== p.categoria) && <tr className="bg-muted/60">
                  <th className="sticky left-0 bg-muted px-2 py-1.5 text-left">{p.categoria || "Sin categoría"}</th>
                  <td colSpan={isAdmin ? 10 : 7}/>
                </tr>}
                <tr className={cn("[&>td]:border-t [&>td]:border-border", p.final > c.total && "text-destructive")}>
                  <td className="sticky left-0 z-[1] bg-card px-2 py-1 font-medium min-w-[135px] max-w-[155px] leading-tight shadow-[2px_0_4px_rgba(0,0,0,.07)]">
                    {c.mixto && (
                      <button
                        onClick={() => toggleExpandido(p.id)}
                        className="mr-1 inline-flex items-center align-middle text-muted-foreground"
                        aria-label={abierto ? "Cerrar desglose" : "Ver desglose de precios mixtos"}
                      >
                        {abierto ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    {p.nombre}
                    {isAdmin && c.venta > 0 && (
                      <button
                        onClick={() => setMixtoId(p.id)}
                        className={cn(
                          "ml-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold",
                          c.mixto ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"
                        )}
                      >
                        {c.mixto ? `Mixto (${(p.tramos ?? []).length})` : "+ Precio mixto"}
                      </button>
                    )}
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">{n2(p.inicio)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{n2(p.entradas)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{n2(p.traslados)}</td>
                  <td className="px-2 py-1 text-right tabular-nums font-semibold">
                    {n2(c.total)}
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">{n2(p.final)}</td>
                  <td className="px-2 py-1 text-right tabular-nums font-semibold">
                    {n2(c.venta)}
                  </td>
                  {isAdmin && (
                    <td className="px-2 py-1 text-right tabular-nums">
                      <NumberInput
                        value={p.precio}
                        onChange={(v) => updateProducto(p.id, { precio: v })}
                        onBlur={() => syncProductoToCatalog(p.id)}
                        className="ml-auto h-7 w-16 rounded-md text-right text-xs"
                      />
                      {(() => {
                        const r = refCat(p.nombre);
                        return r && Number(r.precio) > 0 && Number(r.precio) !== Number(p.precio) ? (
                          <button
                            type="button"
                            onClick={() => updateProducto(p.id, { precio: Number(r.precio) })}
                            className="mt-0.5 block w-full text-right text-[9px] text-muted-foreground underline"
                            title="Último precio en Productos (toca para usarlo)"
                          >
                            Últ. {fmt(Number(r.precio))}
                          </button>
                        ) : null;
                      })()}
                    </td>
                  )}
                  <td className="px-2 py-1 text-right tabular-nums font-semibold text-secondary">
                    {fmt(c.importe)}
                    {c.mixto && (
                      <span
                        className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-secondary align-middle"
                        title="Incluye precios mixtos"
                      />
                    )}
                  </td>
                  {isAdmin && (
                    <td className="px-2 py-1 text-right tabular-nums">
                      <NumberInput
                        value={p.costo}
                        onChange={(v) => updateProducto(p.id, { costo: v })}
                        onBlur={() => syncProductoToCatalog(p.id)}
                        className="ml-auto h-7 w-16 rounded-md text-right text-xs"
                      />
                      {(() => {
                        const r = refCat(p.nombre);
                        return r && Number(r.costo) > 0 && Number(r.costo) !== Number(p.costo) ? (
                          <button
                            type="button"
                            onClick={() => updateProducto(p.id, { costo: Number(r.costo) })}
                            className="mt-0.5 block w-full text-right text-[9px] text-muted-foreground underline"
                            title="Último costo en Productos (toca para usarlo)"
                          >
                            Últ. {fmt(Number(r.costo))}
                          </button>
                        ) : null;
                      })()}
                    </td>
                  )}
                  {isAdmin && (
                    <td className="px-2 py-1 text-right tabular-nums font-semibold text-primary">
                      {fmt(c.ganancia)}
                    </td>
                  )}
                </tr>
                {abierto &&
                  c.mixto &&
                  tramos.map((t) => (
                    <tr
                      key={`${p.id}-mixto-${t.id}`}
                      className="border-t border-border/60 bg-muted/30 text-[11px]"
                    >
                      <td className="sticky left-0 z-[1] bg-card px-2 py-1 pl-4 text-muted-foreground">
                        Precio mixto · {n2(Number(t.cantidad))} × {fmt(Number(t.precio))}
                      </td>
                      <td colSpan={6 + (isAdmin ? 1 : 0)} />
                      <td className="px-2 py-1 text-right tabular-nums text-muted-foreground">
                        {fmt(Number(t.cantidad) * Number(t.precio))}
                      </td>
                      {isAdmin && <td colSpan={2} />}
                    </tr>
                  ))}
                {abierto && c.mixto && c.resto > 0 && (
                  <tr className="border-t border-border/60 bg-muted/30 text-[11px]">
                    <td className="sticky left-0 z-[1] bg-card px-2 py-1 pl-4 text-muted-foreground">
                      Precio base · {n2(c.resto)} × {fmt(p.precio)}
                    </td>
                    <td colSpan={6 + (isAdmin ? 1 : 0)} />
                    <td className="px-2 py-1 text-right tabular-nums text-muted-foreground">
                      {fmt(c.resto * p.precio)}
                    </td>
                    {isAdmin && <td colSpan={2} />}
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {ocultos > 0 && (
        <p className="text-center text-[10px] text-muted-foreground">
          {ocultos} producto(s) sin existencia ocultos (no aparecen en el PDF).
        </p>
      )}

      <PreciosMixtosDialog
        producto={current.productos.find((p) => p.id === mixtoId) ?? null}
        onClose={() => setMixtoId(null)}
        onSave={(tramos) => mixtoId && updateProducto(mixtoId, { tramos } as any)}
      />
    </StepShell>
  );
}

function PreciosMixtosDialog({
  producto,
  onClose,
  onSave,
}: {
  producto: import("@/store/cuadreStore").Producto | null;
  onClose: () => void;
  onSave: (t: import("@/store/cuadreStore").PrecioTramo[]) => void;
}) {
  const [tramos, setTramos] = useState<import("@/store/cuadreStore").PrecioTramo[]>([]);
  useEffect(() => {
    setTramos(producto?.tramos ?? []);
  }, [producto?.id]);
  if (!producto) return null;
  const c = calcProducto({ ...producto, tramos });
  const upd = (id: string, patch: any) =>
    setTramos((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="w-[calc(100vw-1rem)] max-h-[92dvh] max-w-xl overflow-y-auto rounded-3xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="break-words pr-5 text-lg">Precios mixtos · {producto.nombre}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Vendidos: <strong>{n2(c.venta)}</strong>. Indica cuántas unidades se vendieron con otro
          precio de venta o de costo (cambio de precio o lote nuevo). El resto (
          <strong>{n2(c.resto)}</strong>) usa el precio base {fmt(producto.precio)} / costo{" "}
          {fmt(producto.costo)}.
        </p>
        <section className="space-y-2" aria-label="Tramos de precios mixtos">
          {tramos.length === 0 && (
            <p className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
              Todavía no hay precios adicionales registrados.
            </p>
          )}
          {tramos.map((t, index) => (
            <div key={t.id} className="space-y-2 rounded-2xl border border-border/70 bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-muted-foreground">Precio alternativo {index + 1}</p>
                <Button type="button" variant="ghost" size="sm" className="h-8 rounded-lg px-2 text-destructive"
                  aria-label={"Eliminar tramo " + (index + 1)}
                  onClick={() => setTramos((ts) => ts.filter((x) => x.id !== t.id))}>
                  <Trash2 className="mr-1 h-3.5 w-3.5"/> Quitar
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="min-w-0 space-y-1">
                  <span className="text-xs text-muted-foreground">Cantidad</span>
                  <NumberInput value={t.cantidad}
                    onChange={(v) => upd(t.id, { cantidad: v })}
                    className="h-11 w-full rounded-xl px-2 text-right text-sm font-semibold tabular-nums"/>
                </label>
                <label className="min-w-0 space-y-1">
                  <span className="text-xs text-muted-foreground">Precio</span>
                  <NumberInput value={t.precio}
                    onChange={(v) => upd(t.id, { precio: v })}
                    className="h-11 w-full rounded-xl px-2 text-right text-sm font-semibold tabular-nums"/>
                </label>
                <label className="min-w-0 space-y-1">
                  <span className="text-xs text-muted-foreground">Costo</span>
                  <NumberInput value={t.costo}
                    onChange={(v) => upd(t.id, { costo: v })}
                    className="h-11 w-full rounded-xl px-2 text-right text-sm font-semibold tabular-nums"/>
                </label>
              </div>
              <div className="flex items-center justify-between border-t border-border/60 pt-2 text-xs">
                <span className="text-muted-foreground">Importe del tramo</span>
                <strong className="tabular-nums">{fmt(Number(t.cantidad) * Number(t.precio))}</strong>
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" className="h-11 w-full rounded-xl"
            onClick={() =>
              setTramos((ts) => [
                ...ts,
                { id: crypto.randomUUID(), cantidad: 0, precio: producto.precio, costo: producto.costo },
              ])
            }>
            <Plus className="mr-2 h-4 w-4"/> Añadir otro precio
          </Button>
        </section>
        {c.resto < 0 && (
          <p className="text-xs text-destructive">Las cantidades superan las unidades vendidas.</p>
        )}
        <div className="rounded-xl bg-muted p-2 text-xs">
          Importe: <strong>{fmt(c.importe)}</strong> · Costo: <strong>{fmt(c.costoTotal)}</strong>
        </div>
        <DialogFooter className="sticky bottom-0 border-t border-border/60 bg-background/95 pt-3 backdrop-blur">
          <Button variant="outline" className="h-11 rounded-xl" onClick={onClose}>Cancelar</Button>
          <Button className="h-11 rounded-xl"
            disabled={c.resto < 0}
            onClick={() => {
              onSave(tramos.filter((t) => t.cantidad > 0));
              onClose();
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SummaryTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: "emerald" | "primary" | "destructive";
}) {
  const cls =
    accent === "emerald"
      ? "gradient-emerald text-secondary-foreground"
      : accent === "destructive"
      ? "bg-destructive text-destructive-foreground"
      : "gradient-primary text-primary-foreground";
  return (
    <div className={`rounded-2xl p-4 shadow-soft ${cls}`}>
      <div className="text-[10px] font-semibold uppercase tracking-widest opacity-80">
        {label}
      </div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
    </div>
  );
}

/* ================== Step 6: Gastos ================== */
const CATEGORIAS: GastoCategoria[] = [
  "Local",
  "Yanitza",
  "Salida de efectivo",
  "Cuentas por Cobrar",
  "Transferencia",
];

function Step6() {
  const { currents, activePunto, addGasto, updateGasto, removeGasto, settings } =
    useCuadreStore();
  const current = currents[activePunto];
  const [cat, setCat] = useState<GastoCategoria>("Local");
  const [tipo, setTipo] = useState<"Efectivo" | "Producto">("Efectivo");
  const [nombre, setNombre] = useState("");
  const [desc, setDesc] = useState("");
  const [monto, setMonto] = useState(0);
  const [cantidad, setCantidad] = useState(0);
  const [precio, setPrecio] = useState(0);
  const [productoId, setProductoId] = useState<string>("");
  const [editingGastoId, setEditingGastoId] = useState<string | null>(null);
  const [productoOpen, setProductoOpen] = useState(false);
  const [items, setItems] = useState<GastoItem[]>([]);
  // Cuentas por Cobrar: cliente asignado + creación rápida
  const qc = useQueryClient();
  const clientesQ = useQuery({ queryKey: ["clientes"], queryFn: listClientes });
  const [clienteId, setClienteId] = useState<string>("");
  const [clienteOpen, setClienteOpen] = useState(false);
  const [nuevoCliente, setNuevoCliente] = useState("");
  // Estado específico para Transferencia
  const [trFecha, setTrFecha] = useState<Date | undefined>(new Date());
  const [trTransaccion, setTrTransaccion] = useState("");
  const [trImporte, setTrImporte] = useState(0);
  const [trPorcentaje, setTrPorcentaje] = useState(settings.porcentajeTransferencia);
  // En Transferencia con tipo Producto el importe sale de cantidad × precio
  // Si cambia la categoría a Transferencia, resetea el % al predeterminado
  useEffect(() => {
    if (cat === "Transferencia") setTrPorcentaje(settings.porcentajeTransferencia);
  }, [cat, settings.porcentajeTransferencia]);
  const isTransfer = cat === "Transferencia";
  const isCredito = cat === "Cuentas por Cobrar";
  if (!current) return null;

  const total = current.gastos.reduce((s, g) => s + g.monto, 0);
  const productoSel = current.productos.find((p) => p.id === productoId);
  const clienteSel = clientesQ.data?.find((c) => c.id === clienteId);
  // Canasta: líneas ya añadidas + la línea en edición (si está completa)
  const lineaPendiente: GastoItem | null =
    productoId && cantidad && precio
      ? { productoId, productoNombre: productoSel?.nombre ?? "Producto", cantidad, precio }
      : null;
  const itemsFinal: GastoItem[] = (lineaPendiente ? [...items, lineaPendiente] : items).filter((i) => i.cantidad > 0);
  const importeProducto = itemsFinal.reduce((s, it) => s + it.cantidad * it.precio, 0);
  const trImporteEfectivo = isTransfer && tipo === "Producto" ? importeProducto : trImporte;
  const trMontoRecibido = trImporteEfectivo + (trImporteEfectivo * trPorcentaje) / 100;

  const limpiarLinea = () => {
    setCantidad(0);
    setPrecio(0);
    setProductoId("");
  };

  const anadirLinea = () => {
    if (!lineaPendiente) return toast.error("Elige producto, cantidad y precio");
    setItems((xs) => [...xs, lineaPendiente]);
    limpiarLinea();
  };

  const limpiar = (opts?: { keepCliente?: boolean }) => {
    setEditingGastoId(null);
    setNombre("");
    setDesc("");
    setMonto(0);
    limpiarLinea();
    setItems([]);
    if (!opts?.keepCliente) {
      setClienteId("");
      setNuevoCliente("");
    }
    setTrTransaccion("");
    setTrImporte(0);
    setTrFecha(new Date());
    setTrPorcentaje(settings.porcentajeTransferencia);
  };

  const itemsDeGasto = (g: Gasto): GastoItem[] =>
    g.items?.length
      ? g.items
      : g.tipo === "Producto" && g.productoId
      ? [{ productoId: g.productoId, productoNombre: g.productoNombre ?? "Producto", cantidad: g.cantidad ?? 1, precio: g.precio ?? 0 }]
      : [];

  const cargarParaEditar = (g: Gasto) => {
    setEditingGastoId(g.id);
    setCat(g.categoria);
    setTipo(g.tipo);
    setNombre(g.nombre || "");
    setDesc(g.descripcion || "");
    setClienteId(g.clienteId || "");
    limpiarLinea();
    setItems(itemsDeGasto(g));
    if (g.categoria === "Transferencia") {
      setTrFecha(g.fecha ? new Date(g.fecha) : new Date());
      setTrTransaccion(g.transaccion || "");
      setTrImporte(g.importe || g.monto || 0);
      setTrPorcentaje(g.porcentaje ?? settings.porcentajeTransferencia);
    } else if (g.tipo !== "Producto") {
      setMonto(g.monto || 0);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const camposProducto = (its: GastoItem[]) =>
    its.length === 1
      ? {
          items: its,
          productoId: its[0].productoId,
          productoNombre: its[0].productoNombre,
          cantidad: its[0].cantidad,
          precio: its[0].precio,
        }
      : {
          items: its,
          productoId: undefined,
          productoNombre: its.map((i) => i.productoNombre).join(", "),
          cantidad: undefined,
          precio: undefined,
        };

  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    if (guardando) return;
    setGuardando(true);
    try {
    const baseId = editingGastoId;
    const esProducto = tipo === "Producto";
    if (esProducto && itemsFinal.length === 0) return toast.error("Añade al menos un producto");
    if (isTransfer) {
      if (!esProducto && !trImporte) return;
      const descAuto = `(recibido ${fmt(trMontoRecibido)} · cargo ${trPorcentaje}% · ${
        trFecha ? format(trFecha, "dd MMM yyyy", { locale: es }) : "sin fecha"
      })`;
      const payload: Omit<Gasto, "id"> = {
        categoria: "Transferencia",
        nombre: trTransaccion || "—",
        // Los productos solo sirven de calculadora: se guarda una transferencia limpia.
        tipo: "Efectivo",
        descripcion: esProducto
          ? `${itemsFinal.map((i) => `${i.productoNombre} ×${i.cantidad}`).join(", ")} ${descAuto}`
          : descAuto,
        fecha: trFecha?.toISOString(),
        transaccion: trTransaccion,
        importe: trImporteEfectivo,
        porcentaje: trPorcentaje,
        montoRecibido: trMontoRecibido,
        items: undefined,
        productoId: undefined,
        productoNombre: undefined,
        cantidad: undefined,
        precio: undefined,
        monto: trImporteEfectivo,
      };
      if (baseId) updateGasto(baseId, payload);
      else addGasto(payload);
      limpiar();
      toast.success(baseId ? "Transferencia actualizada" : "Transferencia agregada");
      return;
    }
    // Cuentas por Cobrar: exigir cliente y resolver (existente o nuevo)
    let cliId: string | undefined;
    let cliNombre: string | undefined;
    if (isCredito) {
      if (clienteId) {
        cliId = clienteId;
        cliNombre = clienteSel?.nombre;
      } else if (nuevoCliente.trim()) {
        try {
          const c = await upsertCliente({ nombre: nuevoCliente.trim() });
          cliId = c.id;
          cliNombre = c.nombre;
          qc.invalidateQueries({ queryKey: ["clientes"] });
        } catch (e: any) {
          toast.error("No se pudo crear el cliente: " + e.message);
          return;
        }
      } else {
        toast.error("Selecciona o crea un cliente para la cuenta por cobrar");
        return;
      }
    }
    if (!esProducto && !monto) return;
    const payload: Omit<Gasto, "id"> = {
      categoria: cat,
      nombre: cliNombre || nombre || "—",
      tipo,
      descripcion: desc.trim(),
      ...(esProducto ? camposProducto(itemsFinal) : {}),
      clienteId: cliId,
      clienteNombre: cliNombre,
      monto: esProducto ? importeProducto : monto,
    };
    // Cuentas por Cobrar con productos: una sola cuenta por cliente.
    // Si ya existe una para ese cliente, se suman los productos a ella.
    const existente =
      !baseId && isCredito && esProducto
        ? current.gastos.find(
            (g) => g.categoria === "Cuentas por Cobrar" && g.tipo === "Producto" && g.clienteId === cliId
          )
        : undefined;
    if (existente) {
      const merged = [...itemsDeGasto(existente), ...itemsFinal];
      updateGasto(existente.id, {
        ...existente,
        ...camposProducto(merged),
        descripcion: [existente.descripcion, desc.trim()].filter(Boolean).join(" · "),
        monto: merged.reduce((s, i) => s + i.cantidad * i.precio, 0),
      });
    } else if (baseId) updateGasto(baseId, payload);
    else addGasto(payload);
    limpiar({ keepCliente: isCredito });
    toast.success(existente ? `Productos sumados a la cuenta de ${cliNombre}` : baseId ? "Gasto actualizado" : "Gasto agregado");
    } finally {
      setGuardando(false);
    }
  };

  const canastaUI = (
    <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
      <div className="text-[11px] font-semibold text-primary">Productos de esta operación</div>
      {items.length > 0 && (
        <ul className="space-y-1">
          {items.map((it, i) => (
            <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-card px-2 py-1 text-xs">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{it.productoNombre}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  aria-label={`Cantidad de ${it.productoNombre}`}
                  className="h-6 w-14 rounded-md border border-border bg-background px-1 text-right font-mono tabular-nums"
                  value={it.cantidad}
                  onChange={(e) => {
                    const v = Math.max(0, Number(e.target.value) || 0);
                    setItems((xs) => xs.map((x, j) => (j === i ? { ...x, cantidad: v } : x)));
                  }}
                />
                <span className="whitespace-nowrap text-muted-foreground">× {fmt(it.precio)}</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="font-mono tabular-nums">{fmt(it.cantidad * it.precio)}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-destructive"
                  onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Popover open={productoOpen} onOpenChange={setProductoOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" role="combobox" className="h-11 w-full justify-between rounded-xl font-normal">
            <span className="flex items-center gap-2 truncate">
              <Search className="h-4 w-4 opacity-60" />
              {productoSel ? (
                <span className="truncate">
                  {productoSel.nombre} · {fmt(productoSel.precio)}
                </span>
              ) : (
                <span className="text-muted-foreground">Buscar producto…</span>
              )}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command>
            <CommandInput placeholder="Escribe para buscar…" />
            <CommandList>
              <CommandEmpty>Sin resultados</CommandEmpty>
              <CommandGroup>
                {current.productos.filter((p) => calcProducto(p).total > 0).map((p) => (
                  <CommandItem
                    key={p.id}
                    value={p.nombre}
                    onSelect={() => {
                      setProductoId(p.id);
                      setPrecio(p.precio);
                      if (!cantidad) setCantidad(1);
                      setProductoOpen(false);
                    }}
                  >
                    {p.nombre} · {fmt(p.precio)}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <div>
          <Label className="text-xs">Cantidad</Label>
          <NumberInput value={cantidad} onChange={setCantidad} className="mt-1 h-10 rounded-xl" />
        </div>
        <div>
          <Label className="text-xs">Precio</Label>
          <NumberInput value={precio} onChange={setPrecio} className="mt-1 h-10 rounded-xl" />
        </div>
        <Button variant="outline" className="h-10 rounded-xl" onClick={anadirLinea}>
          <Plus className="mr-1 h-4 w-4" /> Añadir
        </Button>
      </div>
      <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
        <span className="text-muted-foreground">
          Subtotal ({itemsFinal.length} producto{itemsFinal.length === 1 ? "" : "s"})
        </span>
        <span className="font-mono font-bold tabular-nums">{fmt(importeProducto)}</span>
      </div>
    </div>
  );

  return (
    <StepShell>
      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs">Categoría</Label>
            <Select value={cat} onValueChange={(v) => setCat(v as any)}>
              <SelectTrigger className="mt-1 h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIAS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {catLabel(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Tipo</Label>
            <Select value={tipo} onValueChange={(v) => setTipo(v as any)}>
              <SelectTrigger className="mt-1 h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Efectivo">Efectivo</SelectItem>
                <SelectItem value="Producto">Producto</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {isCredito && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
            <div className="text-[11px] font-semibold text-primary">
              Cliente de la cuenta por cobrar
            </div>
            <Popover open={clienteOpen} onOpenChange={setClienteOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="h-10 w-full justify-between rounded-xl font-normal"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Search className="h-4 w-4 opacity-60" />
                    {clienteSel ? (
                      <span className="truncate">{clienteSel.nombre}</span>
                    ) : (
                      <span className="text-muted-foreground">Buscar cliente…</span>
                    )}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Escribe el nombre…" />
                  <CommandList>
                    <CommandEmpty>Sin resultados</CommandEmpty>
                    <CommandGroup>
                      <CommandItem
                        value="__nuevo cliente__"
                        onSelect={() => {
                          setClienteId("");
                          setClienteOpen(false);
                        }}
                      >
                        + Nuevo cliente…
                      </CommandItem>
                      {(clientesQ.data ?? []).map((c) => (
                        <CommandItem
                          key={c.id}
                          value={c.nombre}
                          onSelect={() => {
                            setClienteId(c.id);
                            setNuevoCliente("");
                            setClienteOpen(false);
                          }}
                        >
                          {c.nombre}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            {!clienteId && (
              <Input
                placeholder="Nombre del nuevo cliente"
                value={nuevoCliente}
                onChange={(e) => setNuevoCliente(e.target.value)}
                className="h-10 rounded-xl"
              />
            )}
            <p className="text-[11px] text-muted-foreground">
              Al terminar el turno se generará una deuda por cliente sumando
              todos los gastos que le hayas asignado en este cuadre.
            </p>
          </div>
        )}


        {isTransfer ? (
          <>
            <div>
              <Label className="text-xs">Fecha</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "mt-1 h-11 w-full justify-start rounded-xl text-left font-normal",
                      !trFecha && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {trFecha
                      ? format(trFecha, "dd MMM yyyy", { locale: es })
                      : "Selecciona fecha"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={trFecha}
                    onSelect={setTrFecha}
                    className={cn("p-3 pointer-events-auto")}
                    locale={es}
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div>
              <Label className="text-xs">Transacción</Label>
              <Input
                placeholder="Nº de transacción / referencia"
                value={trTransaccion}
                onChange={(e) => setTrTransaccion(e.target.value)}
                className="mt-1 h-11 rounded-xl"
              />
            </div>
            {tipo === "Producto" && canastaUI}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">Importe</Label>
                {tipo === "Producto" ? (
                  <Input
                    value={fmt(trImporteEfectivo)}
                    readOnly
                    disabled
                    className="mt-1 h-11 rounded-xl bg-muted text-right font-mono"
                  />
                ) : (
                  <NumberInput
                    value={trImporte}
                    onChange={setTrImporte}
                    className="mt-1 h-11 rounded-xl"
                  />
                )}
              </div>
              <div>
                <Label className="text-xs">Cargo %</Label>
                <NumberInput
                  value={trPorcentaje}
                  onChange={setTrPorcentaje}
                  className="mt-1 h-11 rounded-xl"
                />
              </div>
              <div>
                <Label className="text-xs">Monto recibido</Label>
                <Input
                  value={fmt(trMontoRecibido)}
                  readOnly
                  disabled
                  className="mt-1 h-11 rounded-xl bg-muted text-right font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Monto recibido = Importe + ({trPorcentaje}% por usar este método de pago).
            </p>
          </>
        ) : (
          <>
            {!isCredito && (
              <div>
                <Label className="text-xs">Nombre (quién recibe)</Label>
                <Input
                  placeholder="Nombre"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className="mt-1 h-11 rounded-xl"
                />
              </div>
            )}
            <div>
              <Label className="text-xs">Descripción</Label>
              <Input
                placeholder={isCredito ? "Nota (opcional, aparece entre paréntesis)" : "Descripción"}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                className="mt-1 h-11 rounded-xl"
              />
            </div>
        {tipo === "Efectivo" ? (
          <div>
            <Label className="text-xs">Monto</Label>
            <NumberInput
              value={monto}
              onChange={setMonto}
              className="mt-1 h-11 rounded-xl"
            />
          </div>
        ) : (
          canastaUI
        )}
          </>
        )}

        <Button
          onClick={guardar}
          disabled={guardando}
          className="h-11 w-full rounded-xl bg-primary text-primary-foreground"
        >
          {guardando ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Plus className="mr-2 h-4 w-4" />
          )}
          {guardando ? "Guardando…" : editingGastoId ? "Guardar cambios" : "Agregar gasto"}
        </Button>
        {editingGastoId && (
          <Button
            variant="outline"
            onClick={() => limpiar()}
            className="h-10 w-full rounded-xl"
          >
            Cancelar edición
          </Button>
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/60 text-[10px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-1 text-left">Categoría</th>
              <th className="px-3 py-1 text-left">Nombre</th>
              <th className="px-3 py-1 text-left">Detalle</th>
              <th className="px-3 py-1 text-right">Monto</th>
              <th className="w-16"></th>
            </tr>
          </thead>
          <tbody>
            {current.gastos.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-3 py-6 text-center text-muted-foreground"
                >
                  Sin gastos registrados
                </td>
              </tr>
            )}
            {ordenarGastos(current.gastos).map((g) => (
              <tr key={g.id} className="border-t border-border align-top">
                <td className="px-3 py-1 text-xs whitespace-nowrap">
                  <span className="rounded-full bg-muted px-2 py-0.5 font-medium">
                    {catLabel(g.categoria)}
                  </span>
                  <div className="mt-0.5 text-[10px] text-muted-foreground">{g.tipo}</div>
                </td>
                <td className="px-3 py-1 text-xs font-medium whitespace-nowrap">{g.nombre}</td>
                <td className="px-3 py-1 text-xs whitespace-nowrap">
                  {gastoLineas(g).map((l, i) => (
                    <div key={i}>{l}</div>
                  ))}
                </td>
                <td className="px-3 py-1 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                  {fmt(g.monto)}
                </td>
                <td className="px-2 py-1 whitespace-nowrap">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => cargarParaEditar(g)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive"
                      onClick={() => removeGasto(g.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-muted/40 font-bold">
            <tr>
              <td colSpan={3} className="px-3 py-1.5">
                Total
              </td>
              <td className="px-3 py-1.5 text-right font-mono tabular-nums text-destructive">
                {fmt(total)}
              </td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </StepShell>
  );
}

/* ================== Step 7: Cuadre de efectivo ================== */
function Step7() {
  const {
    currents, activePunto, setDenominacion, addDivisa, removeDivisa,
    addRecogida, removeRecogida, updateCurrent, mergeRecogidasConfirmadas, history,
  } = useCuadreStore();
  const current = currents[activePunto];
  const { user } = useAuth();
  const { verificado } = useControlTurnos(user?.id);
  const entregas = useQuery({
    queryKey: ["alfaro-efectivo-admin", user?.id],
    queryFn: () => listarEntregasEfectivo(user!.id),
    enabled: Boolean(current && user?.id && verificado),
    refetchInterval: 30000,
    refetchOnWindowFocus: "always",
    retry: false,
  });
  const turnoVinculado = current?.precuadre?.turnoOperativoId;
  const utilizadas = useMemo(() => (entregas.data??[]).filter(e=>e.punto_venta===activePunto && !!cuadreQueUsoEntrega(e,history,current?.id)),[entregas.data,history,activePunto,current?.id]);
  const idsUtilizadas = useMemo(()=>new Set(utilizadas.map(e=>e.id)),[utilizadas]);
  const idsConflictivas = new Set((current?.recogidas??[]).filter(r=>r.entregaEfectivoId && (idsUtilizadas.has(r.entregaEfectivoId) || history.some(h=>h.id!==current?.id && (h.recogidas??[]).some(x=>x.entregaEfectivoId===r.entregaEfectivoId)))).map(r=>r.entregaEfectivoId));
  const turnosConEfectivo = useMemo(() => {
    const mapa = new Map<string, { id: string; dependiente: string; fecha: string; cantidad: number }>();
    for (const e of entregas.data ?? []) {
      if (e.estado !== "confirmada" || e.punto_venta !== activePunto || idsUtilizadas.has(e.id)) continue;
      if (current?.dependiente &&
        normalizarDependiente(e.dependiente) !== normalizarDependiente(current.dependiente)) continue;
      const previo = mapa.get(e.turno_operativo_id);
      if (previo) previo.cantidad++;
      else mapa.set(e.turno_operativo_id, {
        id: e.turno_operativo_id, dependiente: e.dependiente,
        fecha: e.entregado_en, cantidad: 1,
      });
    }
    return [...mapa.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [entregas.data, activePunto, current?.dependiente, idsUtilizadas]);

  useEffect(() => {
    if (!current || !turnoVinculado || !entregas.data) return;
    const importables = entregas.data.filter((e) =>
      e.estado === "confirmada" && !idsUtilizadas.has(e.id) &&
      e.turno_operativo_id === turnoVinculado &&
      e.punto_venta === current.puntoVenta &&
      (!current.dependiente ||
       normalizarDependiente(e.dependiente) === normalizarDependiente(current.dependiente))
    ).map(recogidaDesdeEntrega);
    const existentes = new Set((current.recogidas ?? []).flatMap((r) =>
      [r.id, r.entregaEfectivoId].filter(Boolean) as string[]));
    const nuevos = importables.filter((r) => !existentes.has(r.id));
    if (nuevos.length > 0) mergeRecogidasConfirmadas(nuevos);
  }, [current?.id, current?.recogidas, turnoVinculado, entregas.data, mergeRecogidasConfirmadas, idsUtilizadas]);

  const [divisaOpen, setDivisaOpen] = useState(false);
  const [recOpen, setRecOpen] = useState(false);
  const [recFecha, setRecFecha] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [recQuien, setRecQuien] = useState("Yanitza");
  const [recDen, setRecDen] = useState<Record<string, number>>({});
  const [recConBilletes, setRecConBilletes] = useState(false);
  const [recMonto, setRecMonto] = useState(0);
  const [divisa, setDivisa] = useState({
    moneda: "USD",
    denominacion: 0,
    cantidad: 0,
    tasa: 0,
  });
  if (!current) return null;
  const r = calcCuadre(current);
  const divisas = current.divisas ?? [];
  const totalMonedas = totalDivisas(divisas);
  const totalCup = Object.entries(current.denominaciones).reduce(
    (s, [b, n]) => s + Number(b) * n,
    0
  );
  const recogidas = current.recogidas ?? [];
  const totalRec = totalRecogidas(recogidas);
  const total = totalCup + totalMonedas;
  const restante = r.efectivoADepositar - total - totalRec;
  const recTotal = recConBilletes
    ? Object.entries(recDen).reduce((s, [b, n]) => s + Number(b) * (n || 0), 0)
    : Number(recMonto) || 0;
  const guardarRecogida = () => {
    if (recTotal <= 0) return toast.error("Introduce el importe recogido");
    addRecogida({
      fecha: recFecha,
      quien: recQuien.trim() || undefined,
      denominaciones: recConBilletes ? recDen : {},
      monto: recTotal,
    });
    setRecDen({});
    setRecMonto(0);
    setRecOpen(false);
    toast.success("Recogida agregada");
  };

  const guardarDivisa = () => {
    if (!divisa.moneda.trim() || !divisa.denominacion || !divisa.cantidad || !divisa.tasa) {
      toast.error("Completa moneda, denominación, cantidad y cambio a CUP");
      return;
    }
    addDivisa({
      moneda: divisa.moneda.trim().toUpperCase(),
      denominacion: divisa.denominacion,
      cantidad: divisa.cantidad,
      tasa: divisa.tasa,
    });
    setDivisa({ moneda: divisa.moneda, denominacion: 0, cantidad: 0, tasa: divisa.tasa });
    setDivisaOpen(false);
    toast.success("Divisa agregada");
  };

  return (
    <StepShell onNextDisabled={idsConflictivas.size>0}>
      <div className="grid grid-cols-2 gap-3">
        <SummaryTile label="A depositar" value={fmt(r.efectivoADepositar)} accent="primary" />
        <SummaryTile
          label={restante > 0 ? "Falta contar" : restante < 0 ? "Sobrante" : "Cuadrado"}
          value={fmt(Math.abs(restante))}
          accent={restante > 0 ? "destructive" : "emerald"}
        />
      </div>

      <div className="rounded-2xl gradient-primary p-5 text-primary-foreground shadow-elegant">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest opacity-80">
          <Wallet className="h-3.5 w-3.5" /> Efectivo en caja
        </div>
        <div className="mt-1 text-4xl font-bold">{fmt(total)}</div>
        {totalRec > 0 && (
          <div className="mt-1 text-[11px] opacity-90">
            + Recogidas {fmt(totalRec)} · Total entregado {fmt(total + totalRec)}
          </div>
        )}
        {totalMonedas > 0 && (
          <div className="mt-1 text-[11px] opacity-90">
            CUP {fmt(totalCup)} · Divisas {fmt(totalMonedas)}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-card p-3 shadow-soft space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs uppercase tracking-widest text-muted-foreground">
            Recogidas de efectivo
          </Label>
          <Button variant="outline" size="sm" className="rounded-lg shrink-0"
            onClick={() => setRecOpen(true)}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Agregar manual
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Las entregas confirmadas por administración se incorporan automáticamente
          al arqueo. También puedes añadir recogidas manualmente cuando la dependienta no las haya registrado.
          No vuelvas a añadir una entrega que ya aparezca abajo.
        </p>
        {!turnoVinculado && turnosConEfectivo.length > 0 && (
          <label className="block space-y-1">
            <span className="text-xs font-semibold">Vincular recogidas de un turno operativo</span>
            <select className="h-10 w-full rounded-xl border border-input bg-background px-3 text-xs"
              value="" onChange={(event) => {
                const turnoId = event.target.value;
                if (!turnoId) return;
                const elegido = turnosConEfectivo.find((t) => t.id === turnoId);
                if (!elegido) return;
                if (!window.confirm(`¿Vincular ${elegido.cantidad} recogida(s) confirmada(s) del turno de ${elegido.dependiente}? Verifica que este cuadre corresponde a ese turno.`)) return;
                updateCurrent({
                  precuadre: { ...(current.precuadre ?? {}), turnoOperativoId: turnoId },
                });
              }}>
              <option value="">Selecciona el turno correspondiente…</option>
              {turnosConEfectivo.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.dependiente} · {new Date(t.fecha).toLocaleDateString("es-CU")} · {t.cantidad} recogida(s)
                </option>
              ))}
            </select>
          </label>
        )}
        {turnoVinculado && (
          <p className="rounded-lg bg-secondary/10 p-2 text-[11px] text-secondary">
            Turno operativo vinculado · Las recogidas confirmadas se actualizan aquí sin duplicarse.
            <Button type="button" variant="ghost" size="sm" className="ml-1 h-7 text-xs"
              onClick={() => { void entregas.refetch(); }}>Actualizar</Button>
          </p>
        )}
        {entregas.isError && (
          <p className="rounded-lg bg-amber-500/10 p-2 text-[11px] text-amber-700">
            No fue posible consultar las entregas digitales; las recogidas manuales siguen disponibles.
            No cierres el cuadre sin comprobar los fajos pendientes de recibir.
          </p>
        )}
        {utilizadas.length>0 && <details className="rounded-lg border border-border p-2 text-xs">
          <summary className="cursor-pointer font-semibold">Recogidas ya contabilizadas ({utilizadas.length})</summary>
          {utilizadas.map(e=><div key={e.id} className="border-t border-border py-2 mt-2 text-muted-foreground">
            <p className="font-semibold">{e.dependiente} · {codigoEntrega(e.id)} · {fmt(Number(e.total_recibido??0))}</p>
            <p>{formatoFechaEntrega(e.entregado_en)} · Ya contabilizada, no disponible</p>
            <p>Cuadre: {e.cuadre_contabilizado_fecha ? formatoFechaEntrega(e.cuadre_contabilizado_fecha) : "Historial"}</p>
          </div>)}
        </details>}
        {idsConflictivas.size>0 && <div role="alert" className="rounded-lg border border-destructive/40 p-2 text-xs text-destructive">
          Hay recogidas ya utilizadas en otro cuadre. No podrás continuar hasta retirarlas de este borrador.
          <Button type="button" variant="outline" size="sm" className="mt-2 w-full" onClick={()=>{
            if(window.confirm("¿Retirar únicamente las recogidas duplicadas de este borrador? El cuadre anterior no se modificará.")) updateCurrent({recogidas:recogidas.filter(r=>!idsConflictivas.has(r.entregaEfectivoId))});
          }}>Retirar duplicadas del borrador</Button>
        </div>}
        {recogidas.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Sin recogidas. El conteo de abajo es el efectivo que queda en caja al cuadrar (con él se paga el salario).
          </p>
        ) : (
          <div className="space-y-1.5">
            {recogidas.map((rc) => (
              <div key={rc.id} className="flex items-center gap-2 rounded-xl border border-border p-2 text-xs">
                <div className="flex-1">
                  <div className="font-semibold">
                    {format(new Date(rc.fecha + "T12:00:00"), "dd MMM yyyy", { locale: es })}
                    {rc.quien ? ` · ${rc.quien}` : ""}
                    {rc.entregaEfectivoId && (
                      <span className="ml-1 rounded bg-secondary/10 px-1.5 py-0.5 text-[10px] text-secondary">
                        {codigoEntrega(rc.entregaEfectivoId)} · Confirmada
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {Object.entries(rc.denominaciones)
                      .filter(([, n]) => n > 0)
                      .sort((a, b) => Number(b[0]) - Number(a[0]))
                      .map(([b, n]) => `${n}×$${b}`)
                      .join(" · ")}
                  </div>
                </div>
                <div className="font-mono font-semibold tabular-nums">{fmt(rc.monto)}</div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-lg text-destructive"
                  disabled={!!rc.entregaEfectivoId}
                  title={rc.entregaEfectivoId ? "Recogida verificada; no se puede borrar del cuadre" : "Eliminar recogida manual"}
                  onClick={() => removeRecogida(rc.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <div className="flex justify-between border-t border-border pt-1.5 text-xs font-bold">
              <span>Total recogido</span>
              <span className="font-mono tabular-nums">{fmt(totalRec)}</span>
            </div>
          </div>
        )}
      </div>

      <Label className="block text-xs uppercase tracking-widest text-muted-foreground">
        Efectivo en caja al cuadrar
      </Label>
      <div className="space-y-2">
        {DENOMINACIONES.map((d) => {
          const n = current.denominaciones[String(d)] || 0;
          return (
            <div
              key={d}
              className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-soft"
            >
              <div className="flex h-12 w-16 items-center justify-center rounded-xl gradient-emerald text-sm font-bold text-secondary-foreground">
                ${d}
              </div>
              <div className="flex-1">
                <NumberInput
                  value={n}
                  onChange={(v) => setDenominacion(String(d), v)}
                  className="h-11 rounded-xl"
                  placeholder="0"
                />
              </div>
              <div className="w-20 text-right font-mono text-sm font-semibold tabular-nums">
                {fmt(d * n)}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-border bg-card p-3 shadow-soft space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs uppercase tracking-widest text-muted-foreground">
            Billetes en otra moneda
          </Label>
          <Button
            variant="outline"
            size="sm"
            className="rounded-lg"
            onClick={() => setDivisaOpen(true)}
          >
            <Plus className="mr-1 h-3.5 w-3.5" /> Agregar
          </Button>
        </div>
        {divisas.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Sin billetes en otra moneda.
          </p>
        ) : (
          <div className="space-y-1.5">
            {divisas.map((d) => (
              <div
                key={d.id}
                className="flex items-center gap-2 rounded-xl border border-border p-2 text-xs"
              >
                <div className="flex-1">
                  <div className="font-semibold">
                    {d.cantidad} × {d.denominacion} {d.moneda}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    Cambio {fmt(d.tasa)} / {d.moneda}
                  </div>
                </div>
                <div className="font-mono font-semibold tabular-nums">
                  {fmt(d.denominacion * d.cantidad * d.tasa)}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-lg text-destructive"
                  onClick={() => removeDivisa(d.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <div className="flex justify-between border-t border-border pt-1.5 text-xs font-bold">
              <span>Total divisas</span>
              <span className="font-mono tabular-nums">{fmt(totalMonedas)}</span>
            </div>
          </div>
        )}
      </div>

      <Dialog open={recOpen} onOpenChange={setRecOpen}>
        <DialogContent
          className="flex max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg flex-col gap-0 overflow-hidden p-0"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle className="px-5 pb-4 pt-6 pr-12 text-left">Agregar recogida manual de efectivo</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 space-y-5 overflow-y-auto px-5 pb-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="recogida-fecha">Día de recogida</Label>
                <Input id="recogida-fecha" type="date" value={recFecha} onChange={(e) => setRecFecha(e.target.value)} className="h-11 w-full min-w-0 rounded-lg" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="recogida-quien">Quién recoge (opcional)</Label>
                <Input id="recogida-quien" value={recQuien} onChange={(e) => setRecQuien(e.target.value)} className="h-11 rounded-lg" />
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
              <span>{recConBilletes ? "Con desglose de billetes" : "Solo importe"}</span>
              <input
                type="checkbox"
                role="switch"
                aria-label="Registrar con billetes"
                checked={recConBilletes}
                onChange={(e) => setRecConBilletes(e.target.checked)}
                className="h-5 w-5 accent-primary"
              />
            </label>
            {!recConBilletes ? (
              <div className="space-y-1.5">
                <Label htmlFor="recogida-monto">Importe recogido</Label>
                <NumberInput
                  id="recogida-monto"
                  min={0}
                  value={recMonto}
                  onChange={(v) => setRecMonto(v)}
                  className="h-11 w-full rounded-lg"
                  placeholder="0"
                />
              </div>
            ) : (
            <div>
              <div className="grid grid-cols-[4rem_minmax(0,1fr)_5.5rem] gap-3 border-b border-border pb-2 text-xs text-muted-foreground">
                <span>Billete</span><span>Cantidad</span><span className="text-right">Subtotal</span>
              </div>
              {DENOMINACIONES.map((d) => (
                <div key={d} className="grid grid-cols-[4rem_minmax(0,1fr)_5.5rem] items-center gap-3 border-b border-border/60 py-2">
                  <Label htmlFor={`recogida-${d}`} className="text-sm font-semibold tabular-nums">${d.toLocaleString("es-ES")}</Label>
                  <NumberInput
                    id={`recogida-${d}`}
                    aria-label={`Cantidad de billetes de ${d}`}
                    min={0}
                    step={1}
                    value={recDen[String(d)] || 0}
                    onChange={(v) => setRecDen((x) => ({ ...x, [String(d)]: v }))}
                    className="h-10 w-full min-w-0 rounded-lg"
                    placeholder="0"
                  />
                  <div className="break-words text-right font-mono text-xs tabular-nums">
                    {fmt(d * (recDen[String(d)] || 0))}
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>
          <DialogFooter className="flex-col gap-3 border-t border-border bg-background p-5 sm:flex-col sm:space-x-0">
            <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">Total recogido</span><strong className="font-mono text-lg tabular-nums">{fmt(recTotal)}</strong>
            </div>
            <Button onClick={guardarRecogida} disabled={recTotal <= 0 || !recFecha} className="h-11 w-full rounded-lg gradient-emerald text-secondary-foreground">
              Guardar recogida
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={divisaOpen} onOpenChange={setDivisaOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Billetes en otra moneda</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Moneda</Label>
              <Input
                value={divisa.moneda}
                onChange={(e) => setDivisa({ ...divisa, moneda: e.target.value })}
                className="h-11 rounded-xl"
                placeholder="USD, EUR, MLC…"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Denominación</Label>
                <NumberInput
                  value={divisa.denominacion}
                  onChange={(v) => setDivisa({ ...divisa, denominacion: v })}
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cantidad</Label>
                <NumberInput
                  value={divisa.cantidad}
                  onChange={(v) => setDivisa({ ...divisa, cantidad: v })}
                  className="h-11 rounded-xl"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Cambio a CUP (por 1 {divisa.moneda || "unidad"})</Label>
              <NumberInput
                value={divisa.tasa}
                onChange={(v) => setDivisa({ ...divisa, tasa: v })}
                className="h-11 rounded-xl"
              />
            </div>
            <div className="rounded-xl bg-muted/60 p-2 text-center text-xs">
              {divisa.cantidad} × {divisa.denominacion} × {divisa.tasa} ={" "}
              <strong>
                {fmt(divisa.cantidad * divisa.denominacion * divisa.tasa)}
              </strong>
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={guardarDivisa}
              className="h-11 w-full rounded-xl gradient-emerald text-secondary-foreground"
            >
              Agregar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </StepShell>
  );
}


/* ================== Step 8: Diferencia ================== */
function Step8() {
  const { currents, activePunto, role, updateCurrent } = useCuadreStore();
  const current = currents[activePunto];
  if (!current) return null;
  const c = calcCuadre(current);
  const falta = c.diferencia < 0;
  const sobra = c.diferencia > 0;

  return (
    <StepShell>
      <div className="grid grid-cols-2 gap-3">
        <SummaryTile label="A depositar" value={fmt(c.efectivoADepositar)} accent="primary" />
        <SummaryTile label="En caja" value={fmt(c.efectivoEnCaja)} accent="emerald" />
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">En caja</span>
          <span className="font-mono tabular-nums">{fmt(c.efectivoEnCaja)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">A depositar</span>
          <span className="font-mono tabular-nums">− {fmt(c.efectivoADepositar)}</span>
        </div>
        <div className="my-2 border-t border-border" />
        <div className="flex justify-between font-semibold">
          <span>Diferencia</span>
          <span
            className={cn(
              "font-mono tabular-nums",
              falta && "text-destructive",
              sobra && "text-secondary"
            )}
          >
            {fmt(c.diferencia)}
          </span>
        </div>
      </div>

      <div
        className={cn(
          "rounded-2xl p-5 shadow-elegant",
          falta && "bg-destructive text-destructive-foreground",
          sobra && "gradient-emerald text-secondary-foreground",
          !falta && !sobra && "bg-card border border-border"
        )}
      >
        <div className="flex items-center gap-3">
          {falta ? (
            <AlertTriangle className="h-7 w-7" />
          ) : sobra ? (
            <CheckCircle2 className="h-7 w-7" />
          ) : (
            <CheckCircle2 className="h-7 w-7 text-muted-foreground" />
          )}
          <div className="flex-1">
            <div className="text-xs font-semibold uppercase tracking-widest opacity-80">
              {falta ? "Falta dinero" : sobra ? "Sobrante de caja" : "Caja cuadrada"}
            </div>
            <div className="text-3xl font-bold">{fmt(Math.abs(c.diferencia))}</div>
          </div>
        </div>
      </div>
      {role === "admin" && (falta || current.fondoFaltantePropuesto !== undefined || current.fondoFaltante) && (
        <FondoParaFaltante
          key={current.id}
          cuadreId={current.id}
          faltante={c.faltanteBruto}
          propuesto={current.fondoFaltantePropuesto}
          aplicado={current.fondoFaltante?.monto ?? 0}
          onChange={(monto) => updateCurrent({
            fondoFaltantePropuesto: monto,
            fondoFaltanteOperacion: monto === undefined ? undefined : current.fondoFaltanteOperacion ?? crypto.randomUUID(),
          })}
        />
      )}
    </StepShell>
  );
}

/* ================== Step 9: Salario ================== */
function Step9() {
  const { currents, activePunto, updateCurrent, setSalarioDen, settings, role, originalesEdicion } =
    useCuadreStore();
  const current = currents[activePunto];
  
  // Estado local para agregar una nueva excepción de producto en el cuadre
  const [productoSeleccionado, setProductoSeleccionado] = useState<string>("");
  const [tarifaUnidad, setTarifaUnidad] = useState<number>(10);
  const [mostrarFormExc, setMostrarFormExc] = useState(false);

  if (!current) return null;

  const editandoHistorico = originalesEdicion[activePunto]?.id === current.id;

  // Los ajustes vigentes se aplican a los nuevos turnos.
  useEffect(() => {
    if (editandoHistorico) return;
    const conf = settings.salarioBase[activePunto];
    if (conf && conf !== current.salarioBase) {
      updateCurrent({ salarioBase: conf });
    }
    const modoConf = settings.salarioModo?.[activePunto];
    if (modoConf && modoConf !== current.salarioModo) {
      updateCurrent({ salarioModo: modoConf });
    }
    const pctConf = settings.porcentajeVenta?.[activePunto];
    if (pctConf != null && pctConf !== current.porcentajeVenta) {
      updateCurrent({ porcentajeVenta: pctConf });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePunto, editandoHistorico, settings.salarioBase[activePunto], settings.salarioModo?.[activePunto], settings.porcentajeVenta?.[activePunto]]);

  const c = calcCuadre(current);
  const usaFondo = c.cubiertoConFondo > 0;
  const mostrarImporte = usaFondo ? montoCaja : fmt;

  // Filtro de productos del cuadre que tuvieron venta > 0 (si ninguno tiene venta aún, muestra todos)
  const productosDisponibles = useMemo(() => {
    const conVenta = c.productos.filter((p) => (p.venta ?? 0) > 0);
    return conVenta.length > 0 ? conVenta : c.productos;
  }, [c.productos]);

  const sugerencia = useMemo(
    () => sugerirPagoSalario(c.salarioReal, current.denominaciones),
    [c.salarioReal, current.denominaciones]
  );
  const efectivoRecibido = c.efectivoCajaFinal;
  const noHayEfectivo = efectivoRecibido <= 0;

  useEffect(() => {
    if (usaFondo || editandoHistorico) return;
    const totalSet = Object.values(current.salarioDenominaciones).reduce(
      (s, n) => s + n,
      0
    );
    if (noHayEfectivo && totalSet > 0) {
      DENOMINACIONES.forEach((d) => setSalarioDen(String(d), 0));
      return;
    }
    if (totalSet === 0 && c.salarioReal > 0 && !noHayEfectivo) {
      Object.entries(sugerencia).forEach(([b, n]) => setSalarioDen(b, n));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalPagado = Object.entries(current.salarioDenominaciones).reduce(
    (s, [b, n]) => s + Number(b) * n,
    0
  );

  const sugerenciaCompacta = Object.entries(sugerencia)
    .filter(([, n]) => n > 0)
    .sort(([a], [b]) => Number(b) - Number(a));

  const agregarExcepcion = () => {
    if (!productoSeleccionado) return;
    const actuales = current.salarioExcepcionesProductos ?? [];
    if (actuales.some((e) => e.productoNombre.toLowerCase() === productoSeleccionado.toLowerCase())) {
      return; // ya está agregado
    }
    updateCurrent({
      salarioExcepcionesProductos: [
        ...actuales,
        {
          id: `exc-${Date.now()}`,
          productoNombre: productoSeleccionado,
          tarifaPorUnidad: Number(tarifaUnidad) || 0,
        },
      ],
    });
    setProductoSeleccionado("");
  };

  const eliminarExcepcion = (id: string) => {
    updateCurrent({
      salarioExcepcionesProductos: (current.salarioExcepcionesProductos ?? []).filter((e) => e.id !== id),
    });
  };

  return (
    <StepShell>
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-4">
        <div>
          <Label>Modo de salario</Label>
          <Select
            value={current.salarioModo ?? "base"}
            onValueChange={(v) => {
              const nuevoModo = v as SalarioModo;
              const patch: Partial<DatosCuadre> = { salarioModo: nuevoModo };
              // Si cambia a comisión por producto y el porcentaje está en 0 o 3, sugerir 2.5
              if (nuevoModo === "comision_producto" && (!current.porcentajeVenta || current.porcentajeVenta === 3)) {
                patch.porcentajeVenta = 2.5;
              }
              updateCurrent(patch);
            }}
          >
            <SelectTrigger className="mt-1 h-11 rounded-xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-popover">
              {SALARIO_MODOS.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {SALARIO_MODOS.find((m) => m.value === (current.salarioModo ?? "base"))?.desc}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label>Días trabajados</Label>
            <Input
              type="number"
              value={c.diasCount}
              readOnly
              className="mt-1 h-11 rounded-xl bg-muted"
            />
          </div>
          <div>
            <Label>Base/día</Label>
            <NumberInput
              value={current.salarioBase}
              onChange={(v) => updateCurrent({ salarioBase: v })}
              className="mt-1 h-11 rounded-xl"
              disabled={current.salarioModo === "porcentaje" || current.salarioModo === "comision_producto"}
            />
          </div>
          <div>
            <Label>% venta</Label>
            <NumberInput
              value={current.porcentajeVenta ?? 0}
              onChange={(v) => updateCurrent({ porcentajeVenta: v })}
              className="mt-1 h-11 rounded-xl"
              disabled={current.salarioModo === "base"}
            />
          </div>
        </div>

        <div className="rounded-xl bg-muted/40 p-2.5 text-[11px] text-muted-foreground grid grid-cols-2 gap-2">
                    <div>Por base: <span className="font-semibold text-foreground">{fmt(c.salarioBasePeriodo)}</span></div>
          <div>Por %: <span className="font-semibold text-foreground">{fmt(c.salarioPorPorcentaje)}</span></div>
        </div>

                {/* SELECTOR Y CONFIGURACIÓN DE PRODUCTOS CON TARIFA FIJA */}
        {current.salarioModo === "comision_producto" && (
          <div className="rounded-xl border border-primary/20 bg-muted/20 p-3.5 space-y-3">
            {/* 1. DESGLOSE MATEMÁTICO EN VIVO SITUADO ARRIBA */}
            {c.desgloseExcepciones && c.desgloseExcepciones.length > 0 && (
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs space-y-1.5 shadow-sm">
                <div className="font-semibold text-primary flex items-center justify-between text-xs">
                  <span>Venta general sujeta al {current.porcentajeVenta}%:</span>
                                    <span className="font-mono font-bold">{fmt(c.ventaGeneral)} → {fmt(c.ventaGeneral * ((current.porcentajeVenta ?? 0) / 100))}</span>
                </div>
                {c.desgloseExcepciones.map((exc) => (
                  <div key={exc.nombre} className="flex justify-between text-emerald-600 dark:text-emerald-400 text-[11px]">
                    <span>+ {exc.nombre} ({exc.unidades} u. × ${exc.tarifa} CUP):</span>
                                        <span className="font-mono font-semibold">{fmt(exc.total)}</span>
                  </div>
                ))}
                <div className="border-t border-primary/20 pt-1.5 flex justify-between font-bold text-foreground text-xs">
                  <span>Total Comisión:</span>
                                    <span className="font-mono text-primary text-sm">{fmt(c.salarioPorPorcentaje)}</span>
                </div>
              </div>
            )}

            {/* Cabecera y botón para añadir producto con tarifa fija */}
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-bold text-foreground">Productos con tarifa fija por unidad</span>
              {!mostrarFormExc && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMostrarFormExc(true)}
                  className="h-8 text-xs rounded-xl font-bold"
                >
                  <Plus className="h-3.5 w-3.5 mr-1 text-primary" /> Añadir producto
                </Button>
              )}
            </div>

            {/* FORMULARIO DESPLEGABLE BAJO DEMANDA */}
            {mostrarFormExc && (
              <div className="p-3 bg-card border border-border rounded-xl space-y-2.5 animate-in fade-in-50">
                <div className="text-[11px] font-semibold text-muted-foreground">
                  Selecciona el producto y la tarifa fija por unidad vendida:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-6">
                    <Select value={productoSeleccionado} onValueChange={setProductoSeleccionado}>
                      <SelectTrigger className="h-9 text-xs rounded-lg">
                        <SelectValue placeholder="Seleccionar producto..." />
                      </SelectTrigger>
                      <SelectContent className="bg-popover max-h-56">
                        {productosDisponibles.map((p) => (
                          <SelectItem key={p.id} value={p.nombre} className="text-xs">
                            {p.nombre} ({p.venta} u. vendidas)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="sm:col-span-3">
                    <div className="relative">
                      <Input
                        type="number"
                        value={tarifaUnidad}
                        onChange={(e) => setTarifaUnidad(Number(e.target.value) || 0)}
                        placeholder="Tarifa CUP"
                        className="h-9 text-xs rounded-lg pr-9"
                      />
                      <span className="absolute right-2 top-2 text-[10px] text-muted-foreground font-medium">CUP</span>
                    </div>
                  </div>

                  <div className="sm:col-span-3 flex gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        agregarExcepcion();
                        setMostrarFormExc(false);
                      }}
                      disabled={!productoSeleccionado}
                      className="flex-1 h-9 text-xs rounded-lg font-bold"
                    >
                      Añadir
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setMostrarFormExc(false)}
                      className="h-9 text-xs rounded-lg"
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Lista de productos configurados en este cuadre */}
            {(current.salarioExcepcionesProductos ?? []).length > 0 && (
              <div className="space-y-1.5 pt-1">
                {(current.salarioExcepcionesProductos ?? []).map((exc) => {
                  const prod = c.productos.find(
                    (p) => p.nombre.trim().toLowerCase() === exc.productoNombre.trim().toLowerCase()
                  );
                  const vendidos = Math.max(0, prod?.venta ?? 0);
                  const totalTarifa = vendidos * exc.tarifaPorUnidad;
                  return (
                    <div
                      key={exc.id}
                      className="flex items-center justify-between rounded-lg bg-card border border-border/60 px-2.5 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-medium text-foreground">{exc.productoNombre}</span>
                        <span className="ml-2 text-muted-foreground text-[11px]">
                                                    ({vendidos} u. × {exc.tarifaPorUnidad} CUP = <strong className="text-emerald-600 dark:text-emerald-400">{fmt(totalTarifa)}</strong>)
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => eliminarExcepcion(exc.id)}
                        className="h-7 w-7 text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {usaFondo && (
        <div className="space-y-1 rounded-2xl border bg-card p-4 text-sm">
          <Row label="Faltante original" value={montoCaja(c.faltanteBruto)} />
          <Row label={current.fondoFaltantePropuesto === undefined ? "Cubierto con el fondo" : "Cobertura prevista del fondo"}
            value={montoCaja(c.cubiertoConFondo)} />
          <Row label="Faltante a liquidar" value={montoCaja(c.faltanteNeto)} />
          <Row label="Salario disponible antes de otras deudas" value={montoCaja(c.salarioAntesDeudas)} />
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <SummaryTile label="Bruto" value={mostrarImporte(c.salarioBruto)} accent="primary" />
        {c.descuentoFalta > 0 ? (
          <div className="rounded-2xl bg-destructive p-3 text-destructive-foreground shadow-soft">
            <div className="text-[10px] font-semibold uppercase opacity-80">Descuento</div>
            <div className="text-lg font-bold">{mostrarImporte(c.descuentoFalta)}</div>
          </div>
        ) : (
          <div className="rounded-2xl gradient-emerald p-3 text-secondary-foreground shadow-soft">
            <div className="text-[10px] font-semibold uppercase opacity-80">Sobrante de caja</div>
            <div className="text-lg font-bold">{fmt(c.sobrante)}</div>
          </div>
        )}
        {c.deudaDependiente > 0 ? (
          <div className="rounded-2xl bg-destructive p-3 text-destructive-foreground shadow-soft">
            <div className="text-[10px] font-semibold uppercase opacity-80">Deuda</div>
            <div className="text-lg font-bold">{mostrarImporte(c.deudaDependiente)}</div>
          </div>
        ) : (
          <SummaryTile label="A pagar" value={mostrarImporte(c.salarioReal)} accent="emerald" />
        )}
      </div>

      {role === "admin" && current.puntoVenta === "Mipyme" && c.sobrante > 0 && (
        <label className="flex items-center gap-2 rounded-xl border bg-card p-3 text-sm">
          <input
            type="checkbox"
            checked={current.entregarSobranteMipyme ?? c.propina > 0}
            onChange={(event) => updateCurrent({ entregarSobranteMipyme: event.target.checked })}
          />
          Entregar el sobrante de este turno a la dependienta
        </label>
      )}

      {c.deudaDependiente > 0 && (
        usaFondo ? <p className="text-sm text-destructive">El saldo del faltante se registrará como deuda al guardar el turno.</p>
          : <DeudaDependientePanel monto={c.deudaDependiente} />
      )}
      <PagarDeudasDependientePanel disponible={c.salarioAntesDeudas} />

      {/* Selector de desglose de efectivo a pagar */}
      {c.salarioReal > 0 && (!noHayEfectivo || usaFondo) && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Desglose de efectivo entregado al dependiente
            </Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                DENOMINACIONES.forEach((d) => setSalarioDen(String(d), 0));
                Object.entries(sugerencia).forEach(([b, n]) => setSalarioDen(b, n));
              }}
              className="h-7 text-[11px] rounded-lg"
            >
              Aplicar sugerido
            </Button>
          </div>

                    <div className="space-y-2">
            {DENOMINACIONES.map((d) => {
              const cantidad = current.salarioDenominaciones[d] || 0;
              const enCaja = current.denominaciones[String(d)] || 0;
              const excede = cantidad > enCaja;
              return (
                <label
                  key={d}
                  className={cn(
                    "grid grid-cols-[1.3fr_4.5rem_1fr] items-center gap-2 rounded-xl border p-2 text-xs transition-colors",
                    excede && "border-destructive/60 bg-destructive/5"
                  )}
                >
                  <div className="flex flex-col">
                    <span className="font-semibold">{fmt(d)} ×</span>
                    <span
                      className={cn(
                        "text-[10px]",
                        enCaja === 0
                          ? "text-muted-foreground/60"
                          : excede
                          ? "text-destructive font-medium"
                          : "text-muted-foreground"
                      )}
                    >
                      {enCaja} en caja {excede && "(excede caja)"}
                    </span>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    value={cantidad || ""}
                    placeholder="0"
                    onChange={(e) => setSalarioDen(String(d), Number(e.target.value) || 0)}
                    className={cn(
                      "h-9 text-right font-mono",
                      excede && "border-destructive text-destructive font-bold focus-visible:ring-destructive"
                    )}
                  />
                  <strong className="text-right tabular-nums">= {fmt(d * cantidad)}</strong>
                </label>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-xs pt-1 border-t border-border/40">
            <span className="text-muted-foreground">Efectivo asignado:</span>
            <span className={`font-bold ${totalPagado === c.salarioReal ? "text-emerald-600 dark:text-emerald-400" : "text-amber-500"}`}>
              {montoCaja(totalPagado)} / {montoCaja(c.salarioReal)}
            </span>
          </div>
          {usaFondo && totalPagado > c.salarioReal && (
            <p role="alert" className="text-sm text-destructive">El desglose supera el salario por entregar.</p>
          )}
          {usaFondo && totalPagado < c.salarioReal && (
            <p className="text-sm text-muted-foreground">
              Salario pendiente de entregar: {montoCaja(Math.round((c.salarioReal - totalPagado) * 100) / 100)}.
            </p>
          )}
        </div>
      )}
    </StepShell>
  );
}

/* ================== Step 10: Resumen ================== */
function Step10({ onClose }: { onClose: (cuadreId?: string) => void }) {
  const { currents, activePunto, finalizar, role } = useCuadreStore();
  const qc = useQueryClient();
  const { role: rolReal } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [borradorConfirmado, setBorradorConfirmado] = useState(false);
  const [sinRed, setSinRed] = useState(!navigator.onLine);
  useEffect(() => {
    const actualizar = () => setSinRed(!navigator.onLine);
    window.addEventListener("online", actualizar);
    window.addEventListener("offline", actualizar);
    return () => {
      window.removeEventListener("online", actualizar);
      window.removeEventListener("offline", actualizar);
    };
  }, []);
  const enCurso = useRef(false);
  const current = currents[activePunto];
  if (!current) return null;
  const isAdmin = role === "admin";
  const c = calcCuadre(current);
  const sinCosto10 = productosSinCosto(current.productos);
  const cierreEnServidor = !!current.planAbonoSalario ||
    (current.fondoFaltantePropuesto ?? current.fondoFaltante?.monto) !== undefined ||
    (current.recogidas ?? []).some((r) => r.entregaEfectivoId);
  const conservarBorrador = () => {
    const guardado = conservarCuadreParaCerrar(activePunto);
    setBorradorConfirmado(guardado);
    if (guardado) toast.success("Borrador guardado en este dispositivo. Puedes retomarlo en el paso 10.");
    else toast.error("No pude confirmar el guardado local. Mantén esta pantalla abierta.");
    return guardado;
  };
  const verificarCierre = async () => {
    if (!navigator.onLine || !await ensureCloudSession()) {
      conservarBorrador();
      return false;
    }
    if (PIN_UNIFICADO_ACTIVO && !await comprobarSesionUnificada()) {
      conservarBorrador();
      toast.error("La sesión debe verificarse antes de confirmar el cierre.");
      return false;
    }
    return true;
  };

  const finalizarTurno = async () => {
    if (enCurso.current) return;
    if (sinCosto10.length > 0) {
      toast.error("Faltan precios de costo: no se puede finalizar");
      return;
    }
    const plan = current.planAbonoSalario;
    const cobertura = current.fondoFaltantePropuesto ?? current.fondoFaltante?.monto;
    if (cobertura !== undefined && (cobertura <= 0 || Math.round(cobertura * 100) > Math.round(c.faltanteBruto * 100))) {
      toast.error("El faltante cambió. Revisa el importe del fondo en el paso Diferencia.");
      return;
    }
    if ((cobertura !== undefined || current.planAbonoSalario?.nuevaDeuda) && (c.salarioPagado ?? 0) > c.salarioReal) {
      toast.error("El efectivo registrado supera el salario por entregar. Revisa el desglose.");
      return;
    }
    if (plan?.nuevaDeuda && cobertura !== undefined) {
      toast.error("Revisa el paso Salario: la cuenta del turno y el Fondo requieren cierres separados.");
      return;
    }
    if (plan) {
      const total = plan.aplicaciones.reduce((s, item) => s + Math.round(item.monto * 100), 0);
      if (total !== Math.round(c.descuentoDeudas * 100)) {
        toast.error("El salario disponible cambió. Revisa los abonos en el paso Salario.");
        return;
      }
    }
    // Nunca conciliar el mismo fajo verificado dos veces, ni dentro del
    // mismo cuadre ni dentro de otro ya guardado en el historial.
    const fajosRepetidos = fajosDuplicadosEnCuadres(current, useCuadreStore.getState().history);
    if (fajosRepetidos.length > 0) {
      toast.error("Recogida duplicada: " + fajosRepetidos.map(codigoEntrega).join(", ") +
        ". Ya aparece en otro cuadre o está repetida. Revisa el arqueo antes de cerrar.");
      return;
    }
    const esEdicionHistorica = useCuadreStore.getState().history.some((item) => item.id === current.id);
    const guardabaHistoricoConFondo = cobertura !== undefined &&
      useCuadreStore.getState().history.some((item) => item.id === current.id);
    if (plan || cobertura !== undefined) {
      enCurso.current = true;
      setCerrando(true);
      try {
        if (!await verificarCierre()) return;
        const store = useCuadreStore.getState();
        const { fondoFaltanteOperacion, ...datos } = current;
        const snap = { ...datos, finalizado: true, regimenSobrantes: current.regimenSobrantes ?? esTurnoFondoSobrantes(current) };
        let guardado: DatosCuadre;
        if (cobertura !== undefined) {
          const operacion = fondoFaltanteOperacion ?? crypto.randomUUID();
          if (!fondoFaltanteOperacion && store.currents[store.activePunto]?.id === current.id) {
            store.updateCurrent({ fondoFaltanteOperacion: operacion });
          }
          const original = store.originalesEdicion[activePunto];
          const previo = original?.id === current.id ? original : store.history.find((item) => item.id === current.id);
          guardado = await cerrarCuadreConFondo({ ...snap, fondoFaltantePropuesto: cobertura }, operacion, previo ?? null);
        } else {
          guardado = await cerrarCuadreConAbono(snap, Math.round(c.salarioAntesDeudas * 100) / 100);
        }
        finalizar(guardado);
        for (const key of ["caja-sobrantes", "cuadre-historico", "deudas", "deudas-all", "abonos", "abonos-por-deuda"]) {
          void qc.invalidateQueries({ queryKey: [key] });
        }
        const turnoId = guardado.precuadre?.turnoId;
        if (turnoId) void marcarPrecuadreConciliado(turnoId).catch(console.warn);
      } catch (error) {
        conservarBorrador();
        toast.error((error as Error).message || "No se pudo guardar la liquidación.");
        return;
      } finally {
        enCurso.current = false;
        setCerrando(false);
      }
    } else if ((current.recogidas??[]).some(r=>r.entregaEfectivoId)) {
      // Los fajos digitales necesitan confirmación atómica en la nube antes del cierre local.
      enCurso.current = true; setCerrando(true);
      try {
        if (!await verificarCierre()) return;
        const snap = {...current, finalizado:true, regimenSobrantes:current.regimenSobrantes??esTurnoFondoSobrantes(current)};
        await pushCuadre(snap);
        finalizar(snap);
        void qc.invalidateQueries({queryKey:["alfaro-efectivo-admin"]});
      } catch(error) { conservarBorrador(); toast.error((error as Error).message || "No se pudo verificar el efectivo."); return; }
      finally {enCurso.current=false;setCerrando(false);}
    } else {
      finalizar();
      const store = useCuadreStore.getState();
      const snap = store.history.find((item) => item.id === current.id);
      if (!snap) return;
      store.markPendingCuadre(snap.id);
      pushCuadre(snap)
        .then(() => useCuadreStore.getState().clearPendingCuadre(snap.id))
        .catch(() => toast.warning("Guardado en el teléfono. Se subirá cuando haya conexión."));
    }
    limpiarMarcaCierrePendiente(activePunto, current.id);
    if (!guardabaHistoricoConFondo) {
      localStorage.setItem("alfaro-catalogo-pending", "1");
      pushAllCatalogo()
        .then(() => localStorage.removeItem("alfaro-catalogo-pending"))
        .catch(console.warn);
    }
    toast.success("Cuadre guardado en historial");
    onClose(rolReal === "admin" && !esEdicionHistorica ? current.id : undefined);
  };

  return (
    <StepShell hideNext>
      {sinCosto10.length > 0 && (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          <div className="mb-1 flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4" /> No se puede finalizar ni generar PDF: faltan precios de costo
          </div>
          Vuelve al paso 5 y ponlos en: {sinCosto10.map((p) => p.nombre).join(", ")}.
        </div>
      )}
      <div className="rounded-2xl gradient-primary p-5 text-primary-foreground shadow-elegant">
        <div className="text-xs font-semibold uppercase tracking-widest opacity-80">
          {current.puntoVenta} · {current.dependiente} ·{" "}
          {format(new Date(current.fecha), "dd MMM yyyy", { locale: es })}
        </div>
        <div className="mt-2 text-4xl font-bold">
          {isAdmin ? fmt(c.gananciaNeta) : fmt(c.totalVenta)}
        </div>
        <div className="mt-1 text-sm opacity-90">
          {isAdmin ? "Ganancia neta del turno" : "Venta total del turno"}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <SummaryTile label="Venta total" value={fmt(c.totalVenta)} accent="emerald" />
        {isAdmin && (
          <SummaryTile label="Costo total" value={fmt(c.totalCosto)} accent="primary" />
        )}
        {isAdmin && (
          <SummaryTile label="Ganancia bruta" value={fmt(c.gananciaTotal)} accent="emerald" />
        )}
        <SummaryTile label="Total gastos" value={fmt(c.totalGastos)} accent="destructive" />
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
        <div className="mb-2 text-sm font-semibold">Gastos por categoría</div>
        <div className="space-y-1.5 text-sm">
          {CATEGORIAS.map((cat) => (
            <div key={cat} className="flex justify-between">
              <span className="text-muted-foreground">{cat}</span>
              <span className="font-mono tabular-nums">
                {fmt(c.gastosPorCategoria[cat] || 0)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft space-y-1.5 text-sm">
        <Row label="Efectivo a depositar" value={fmt(c.efectivoADepositar)} />
        {c.efectivoRecogido > 0 && (
          <Row label="Recogidas de efectivo" value={fmt(c.efectivoRecogido)} />
        )}
        <Row
          label={c.efectivoRecogido > 0 ? "Efectivo entregado (total)" : "Efectivo en caja"}
          value={fmt(c.efectivoEnCaja)}
        />
        <Row
          label="Diferencia"
          value={fmt(c.diferencia)}
          highlight={c.diferencia < 0 ? "destructive" : c.diferencia > 0 ? "emerald" : undefined}
          icon={c.diferencia < 0 ? TrendingDown : c.diferencia > 0 ? TrendingUp : undefined}
        />
        {c.cubiertoConFondo > 0 && (
          <>
            <Row label={current.fondoFaltantePropuesto === undefined ? "Cubierto con el fondo" : "Cobertura prevista del fondo"} value={montoCaja(c.cubiertoConFondo)} />
            <Row label="Faltante neto" value={montoCaja(c.faltanteNeto)} />
          </>
        )}
        <Row label="Salario bruto" value={montoCaja(c.salarioBruto)} />
        {current.entregarSobranteMipyme && c.sobranteEntregado > 0 && (
          <Row label="Sobrante entregado" value={fmt(c.sobranteEntregado)} />
        )}
        {c.propina > 0 && <Row label="Propina histórica" value={fmt(c.propina)} highlight="emerald" />}
        {c.descuentoFalta > 0 && (
          <Row
            label="− Descuento por faltante"
            value={montoCaja(c.descuentoFalta)}
            highlight="destructive"
          />
        )}
        {c.descuentoDeudas > 0 && (
          <Row
            label="− Deudas pagadas del dependiente"
            value={montoCaja(c.descuentoDeudas)}
            highlight="destructive"
          />
        )}
        {c.deudaDependiente > 0 ? (
          <Row label="Deuda" value={montoCaja(c.deudaDependiente)} highlight="destructive" />
        ) : (
          <Row label="Salario calculado" value={montoCaja(c.salarioReal)} highlight="emerald" />
        )}
        {c.cubiertoConFondo > 0 && c.salarioReal > (c.salarioPagado ?? 0) && (
          <Row label="Salario pendiente" value={montoCaja(c.salarioReal - (c.salarioPagado ?? 0))} />
        )}
        <Row label="Salario pagado" value={c.salarioPagado === null ? "Sin desglose" : montoCaja(c.salarioPagado)} />
      </div>

      {current.productos.some((p) => p.notaDesbloqueo) && (
        <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-4 shadow-soft text-sm dark:bg-amber-950/30">
          <div className="mb-2 flex items-center gap-2 font-semibold">
            <LockOpen className="h-4 w-4" /> Notas de desbloqueo de inicios
          </div>
          <ul className="space-y-1.5 text-xs">
            {current.productos
              .filter((p) => p.notaDesbloqueo)
              .map((p) => (
                <li key={p.id}>
                  <strong>{p.nombre}:</strong> {p.notaDesbloqueo}
                </li>
              ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {isAdmin ? (
          <Button
            variant="outline"
            className="h-12 rounded-xl"
            disabled={sinCosto10.length > 0}
            onClick={() => generarPDF(current)}
          >
            <FileDown className="mr-2 h-4 w-4" /> Generar PDF
          </Button>
        ) : (
          <div />
        )}
        <Button
          onClick={() => { if (sinRed && cierreEnServidor) conservarBorrador(); else setConfirmOpen(true); }}
          disabled={sinCosto10.length > 0 || cerrando}
          className="h-12 rounded-xl gradient-emerald text-secondary-foreground shadow-emerald"
        >
          <CheckCircle2 className="mr-2 h-4 w-4" /> {sinRed && cierreEnServidor ? "Guardar para finalizar" : "Finalizar turno"}
        </Button>
      </div>
      {(sinRed || borradorConfirmado || borradorCuadreProtegido(activePunto)) && (
        <div className="space-y-2 rounded-xl border border-border p-3">
          <p role="status" className="text-xs text-muted-foreground">
            {borradorConfirmado || borradorCuadreProtegido(activePunto)
              ? "Cuadre pendiente de finalizar. Puedes retomarlo en este dispositivo."
              : "Sin conexión. Puedes conservar el cuadre en este dispositivo."}
          </p>
          {cierreEnServidor && <p className="text-xs">Cuando vuelva internet, pulsa Finalizar turno para verificar el cierre.</p>}
          <Button type="button" variant="outline" size="sm" disabled={cerrando}
            onClick={conservarBorrador}>Guardar borrador en este dispositivo</Button>
        </div>
      )}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>¿Finalizar el turno?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Se cerrará el cuadre de <strong>{current.dependiente || "—"}</strong> en {current.puntoVenta} y
            se guardará en el historial. Revisa que todo esté correcto antes de continuar.
          </p>
          {c.cubiertoConFondo > 0 && (
            <p className="text-sm">Cobertura total del fondo para este turno: <strong>{montoCaja(c.cubiertoConFondo)}</strong>.</p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" className="rounded-xl" onClick={() => setConfirmOpen(false)}>
              Revisar
            </Button>
            <Button
              className="rounded-xl gradient-emerald text-secondary-foreground"
              onClick={() => {
                setConfirmOpen(false);
                void finalizarTurno();
              }}
            >
              {cerrando ? "Guardando…" : "Sí, finalizar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </StepShell>
  );
}

function Row({
  label,
  value,
  highlight,
  icon: Icon,
}: {
  label: string;
  value: string;
  highlight?: "emerald" | "destructive";
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          "flex items-center gap-1 font-mono font-semibold tabular-nums",
          highlight === "emerald" && "text-secondary",
          highlight === "destructive" && "text-destructive"
        )}
      >
        {Icon && <Icon className="h-3.5 w-3.5" />}
        {value}
      </span>
    </div>
  );
}

/* ========== Deuda del dependiente (faltante > salario bruto) ========== */
function DeudaDependientePanel({ monto }: { monto: number }) {
  const { currents, activePunto, updateCurrent } = useCuadreStore();
  const current = currents[activePunto];
  const qc = useQueryClient();
  const [guardando, setGuardando] = useState(false);
  const { data: clientes = [] } = useQuery({
    queryKey: ["clientes"],
    queryFn: listClientes,
  });
  if (!current) return null;

  const registrada = !!current.deudaDependienteId;
  const nombre = current.dependiente?.trim() || "Dependiente";

  const registrar = async () => {
    setGuardando(true);
    try {
      let cliente: Cliente | undefined = clientes.find(
        (c) => normalizarDependiente(c.nombre) === normalizarDependiente(nombre)
      );
      if (!cliente) {
        cliente = (await upsertCliente({
          nombre,
          observaciones: "Dependiente",
        })) as Cliente;
      }
      const deuda = await crearDeuda({
        cliente_id: cliente.id,
        cuadre_id: current.id,
        cuadre_label: `Faltante · ${current.puntoVenta} · ${format(
          new Date(current.fecha),
          "dd MMM yyyy",
          { locale: es }
        )}`,
        productos: [],
        total: Math.round(monto * 100) / 100,
      });
      updateCurrent({ deudaDependienteId: deuda.id });
      qc.invalidateQueries({ queryKey: ["clientes"] });
      qc.invalidateQueries({ queryKey: ["deudas"] });
      toast.success(`Deuda registrada a ${nombre}`);
    } catch (e: any) {
      toast.error(e?.message ?? "No se pudo registrar la deuda");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 shadow-soft space-y-2">
      <div className="flex items-center gap-2 text-sm font-semibold text-destructive">
        <AlertTriangle className="h-4 w-4" />
        El faltante supera el salario bruto
      </div>
      <p className="text-xs text-muted-foreground">
        No hay salario a pagar. Queda una deuda de{" "}
        <strong className="text-foreground">{fmt(monto)}</strong> a nombre de{" "}
        <strong className="text-foreground">{nombre}</strong>.
      </p>
      <Button
        onClick={registrar}
        disabled={registrada || guardando}
        className="h-11 w-full rounded-xl"
        variant={registrada ? "outline" : "destructive"}
      >
        {registrada
          ? "Deuda ya registrada en Cuentas por cobrar"
          : guardando
          ? "Registrando…"
          : "Registrar como cuenta por cobrar"}
      </Button>
    </div>
  );
}

/* ========== Pagar deudas propias del dependiente con su salario ========== */
function PagarDeudasDependientePanel({ disponible }: { disponible: number }) {
  const { currents, activePunto, updateCurrent } = useCuadreStore();
  const current = currents[activePunto];
  const [abierto, setAbierto] = useState(false);
  const [sel, setSel] = useState<Record<string, number>>({});
  const [cuentaTurno, setCuentaTurno] = useState({ concepto: "", total: 0, descuento: 0 });

  const nombre = current?.dependiente?.trim() ?? "";
  const { data: clientes = [] } = useQuery({ queryKey: ["clientes"], queryFn: listClientes });
  const cliente = clientes.find(
    (c) => normalizarDependiente(c.nombre) === normalizarDependiente(nombre)
  );
  const { data: deudas = [] } = useQuery({
    queryKey: ["deudas", cliente?.id],
    queryFn: () => listDeudas(cliente!.id),
    enabled: !!cliente?.id,
  });

  if (!current) return null;

  const pendientes = (deudas as Deuda[]).filter((d) =>
    d.saldo > 0.009 && d.id !== current.deudaDependienteId && d.cuadre_id !== current.id
  );
  const yaPagado = current.abonoDeudasId ? current.descuentoDeudas ?? 0 : 0;
  const importeTurno = Math.round(cuentaTurno.total * 100) / 100;
  const descuentoTurno = Math.round(cuentaTurno.descuento * 100) / 100;
  const totalSel = (Object.values(sel).reduce((s, n) => s + Math.round(n * 100), 0) +
    Math.round(descuentoTurno * 100)) / 100;
  const puedeAgregarCuenta = PIN_UNIFICADO_ACTIVO && !current.finalizado &&
    !(current.fondoFaltantePropuesto ?? current.fondoFaltante?.monto) &&
    !(deudas as Deuda[]).some((d) => d.cuadre_id === current.id);
  const hayCuenta = importeTurno > 0 || descuentoTurno > 0 || !!cuentaTurno.concepto.trim();
  const cuentaInvalida = hayCuenta && (!puedeAgregarCuenta || importeTurno <= 0 ||
    descuentoTurno <= 0 || descuentoTurno > importeTurno || cuentaTurno.concepto.trim().length < 3);
  const restante = Math.max(0, disponible - yaPagado - totalSel);
  const excede = totalSel > Math.floor((disponible - yaPagado) * 100 + 1e-6) / 100;

  const registrar = () => {
    if (!cliente || excede || cuentaInvalida || current.abonoDeudasId) return;
    const aplicaciones = pendientes.flatMap((deuda) => {
      const monto = Math.round((sel[deuda.id] ?? 0) * 100) / 100;
      return monto > 0 ? [{ deuda_id: deuda.id, monto }] : [];
    });
    if (aplicaciones.some((item) => item.monto > pendientes.find((d) => d.id === item.deuda_id)!.saldo)) return;
    const nuevaDeuda = hayCuenta ? {
      id: current.planAbonoSalario?.nuevaDeuda?.id ?? crypto.randomUUID(),
      concepto: cuentaTurno.concepto.trim(), total: importeTurno,
    } : undefined;
    if (nuevaDeuda) aplicaciones.push({ deuda_id: nuevaDeuda.id, monto: descuentoTurno });
    const descuento = aplicaciones.reduce((s, item) => s + Math.round(item.monto * 100), 0) / 100;
    updateCurrent({
      planAbonoSalario: descuento > 0 ? { clienteId: cliente.id, aplicaciones, nuevaDeuda } : undefined,
      descuentoDeudas: descuento,
      ...((current.fondoFaltantePropuesto ?? current.fondoFaltante?.monto)
        ? {}
        : { salarioDenominaciones: sugerirPagoSalario(disponible - descuento, current.denominaciones) }),
    });
    setAbierto(false);
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-soft space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">Deudas del dependiente</div>
          <div className="text-[11px] text-muted-foreground">
            {!nombre
              ? "Selecciona un dependiente en el paso 1"
              : !cliente
              ? `${nombre} no tiene ficha de cliente`
              : pendientes.length === 0
              ? `${nombre} no tiene deudas anteriores pendientes`
              : `${pendientes.length} deuda(s) pendiente(s)`}
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-9 rounded-xl text-xs"
          disabled={!cliente || !!current.abonoDeudasId || (pendientes.length === 0 && !puedeAgregarCuenta && !current.planAbonoSalario) || (disponible <= 0 && !current.planAbonoSalario)}
          onClick={() => {
            const plan = current.planAbonoSalario;
            const nueva = plan?.nuevaDeuda;
            setSel(Object.fromEntries((plan?.aplicaciones ?? []).filter((a) => a.deuda_id !== nueva?.id)
              .map((a) => [a.deuda_id, a.monto])));
            setCuentaTurno({ concepto: nueva?.concepto ?? "", total: nueva?.total ?? 0,
              descuento: plan?.aplicaciones.find((a) => a.deuda_id === nueva?.id)?.monto ?? 0 });
            setAbierto(true);
          }}
        >
          Pagar deudas
        </Button>
      </div>

      {current.planAbonoSalario && <p className="text-xs text-muted-foreground">El abono se registra al finalizar el cuadre.</p>}
      {current.planAbonoSalario?.nuevaDeuda && (
        <Row label={`Cuenta del turno · ${current.planAbonoSalario.nuevaDeuda.concepto}`}
          value={formatoCUP(current.planAbonoSalario.nuevaDeuda.total)} />
      )}
      <Row label="Salario disponible" value={formatoCUP(disponible)} />
      <Row label="A entregar" value={formatoCUP(Math.max(0, disponible - (current.descuentoDeudas ?? 0)))} />
      {(current.descuentoDeudas ?? 0) > 0 && (
        <div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-2 text-xs">
          <span className="text-muted-foreground">Descontado del salario</span>
          <span className="font-mono font-bold tabular-nums text-destructive">
            −{formatoCUP(current.descuentoDeudas ?? 0)}
          </span>
        </div>
      )}

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pagar deudas de {nombre}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-[50vh] overflow-y-auto">
            {puedeAgregarCuenta && (
              <fieldset className="space-y-2 rounded-xl border border-border p-3">
                <legend className="px-1 text-xs font-semibold">Cuenta de este turno</legend>
                <label className="block text-xs">Concepto
                  <Input maxLength={120} value={cuentaTurno.concepto}
                    onChange={(e) => setCuentaTurno({ ...cuentaTurno, concepto: e.target.value })} />
                </label>
                <label className="block text-xs">Importe de la deuda
                  <NumberInput value={cuentaTurno.total} onChange={(total) => setCuentaTurno({ ...cuentaTurno, total })} />
                </label>
                <label className="block text-xs">Descontar del salario
                  <NumberInput value={cuentaTurno.descuento}
                    onChange={(descuento) => setCuentaTurno({ ...cuentaTurno, descuento })} />
                </label>
                <Row label="Saldo de la cuenta" value={formatoCUP(Math.max(0, importeTurno - descuentoTurno))} />
                {cuentaInvalida && <p className="text-xs text-destructive">Revisa el concepto y el importe del descuento.</p>}
                {hayCuenta && <Button type="button" size="sm" variant="ghost"
                  onClick={() => setCuentaTurno({ concepto: "", total: 0, descuento: 0 })}>Quitar cuenta del turno</Button>}
              </fieldset>
            )}
            {!puedeAgregarCuenta && hayCuenta && (
              <Button type="button" size="sm" variant="outline"
                onClick={() => setCuentaTurno({ concepto: "", total: 0, descuento: 0 })}>Quitar cuenta del turno</Button>
            )}
            {pendientes.map((d) => (
              <div key={d.id} className="rounded-xl border border-border p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">
                    {d.cuadre_label ??
                      format(new Date(d.fecha), "dd MMM yyyy", { locale: es })}
                  </span>
                  <span className="font-mono tabular-nums text-muted-foreground">
                    saldo {fmt(d.saldo)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <NumberInput
                    value={sel[d.id] ?? 0}
                    onChange={(v) =>
                      setSel((s) => ({ ...s, [d.id]: Math.max(0, Math.min(v, d.saldo)) }))
                    }
                    className="h-9 flex-1 rounded-lg"
                    placeholder="0"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-9 rounded-lg text-xs"
                    onClick={() =>
                      setSel((s) => ({
                        ...s,
                        [d.id]: Math.min(
                          d.saldo,
                          Math.max(0, disponible - yaPagado - (totalSel - (s[d.id] ?? 0)))
                        ),
                      }))
                    }
                  >
                    Máx
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-1 rounded-xl bg-muted/50 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Salario disponible</span>
              <span className="font-mono tabular-nums">{formatoCUP(disponible - yaPagado)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">A descontar</span>
              <span className="font-mono tabular-nums text-destructive">
                −{formatoCUP(totalSel)}
              </span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Queda por pagar</span>
              <span className="font-mono tabular-nums text-secondary">{formatoCUP(restante)}</span>
            </div>
          </div>
          {excede && (
            <p className="text-xs font-medium text-destructive">
              El total supera el salario disponible.
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button onClick={registrar} disabled={excede || cuentaInvalida || (totalSel <= 0 && !current.planAbonoSalario)}>
              Guardar descuento para el cierre
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
