"use client";

/**
 * O campo no React: um único <canvas> atrás do site inteiro e os lugares
 * (`FieldSlot`) que cada tela reserva para a sua forma.
 *
 * Uma tela não fala com o canvas. Ela põe um <FieldSlot shape={...}> onde quer
 * o desenho; o slot ocupa o espaço no layout e o campo leva os quadradinhos
 * até lá. Quando a tela sai, o slot sai junto e o campo passa para o próximo
 * ou descansa.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useStill } from "@/hooks/use-motion";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/lib/use-media-query";

import { restShape } from "./data-shapes";
import { Field } from "./engine";
import { MAX_CELLS, MAX_CELLS_SMALL_SCREEN, rowsPerCell } from "./scale";
import type { Rect, ShapeMaker, ShapeSpace } from "./shape";

interface Slot {
  element: HTMLElement;
  shape: ShapeMaker;
  /** Entre dois lugares na tela, vale o de maior prioridade (o carregamento cobre tudo). */
  priority: number;
}

interface FieldRegistry {
  /** Mostra uma forma; devolve a função que a retira. */
  show: (slot: Slot) => () => void;
}

const FieldContext = createContext<FieldRegistry | null>(null);

/** Abaixo desta largura, menos quadradinhos e formas menores. */
export const SMALL_SCREEN = 768;

/** Mede a caixa do slot e as partes marcadas com data-area dentro dela. */
function measure(element: HTMLElement | null): ShapeSpace {
  const window_ = { windowWidth: window.innerWidth, windowHeight: window.innerHeight };
  const small = window.innerWidth < SMALL_SCREEN;
  if (!element) {
    const { windowWidth: width, windowHeight: height } = window_;
    return { width, height, left: 0, top: 0, areas: {}, small, ...window_ };
  }
  const box = element.getBoundingClientRect();
  const areas: Record<string, Rect> = {};
  for (const part of element.querySelectorAll<HTMLElement>("[data-area]")) {
    const { left, top, width, height } = part.getBoundingClientRect();
    areas[part.dataset["area"]!] = { x: left - box.left, y: top - box.top, width, height };
  }
  const { width, height, left, top } = box;
  return { width, height, left, top, areas, small, ...window_ };
}

/** Liga o motor à página: tamanho, rolagem, ponteiro, cliques e digitação. */
function connect(canvas: HTMLCanvasElement, field: Field, slots: Slot[]) {
  let shown: Slot | undefined;
  let size = "";

  const current = () =>
    slots.reduce<Slot | undefined>(
      (best, slot) => (!best || slot.priority >= best.priority ? slot : best),
      undefined,
    );

  /** Refaz a forma se o lugar mudou de dono ou de tamanho; senão só acompanha a posição. */
  function update(force = false) {
    const slot = current();
    const space = measure(slot?.element ?? null);
    // Um slot ainda sem tamanho (tela escondida) não tem onde desenhar.
    if (slot && (space.width === 0 || space.height === 0)) return;
    const nextSize = `${space.width}x${space.height}/${space.windowWidth}x${space.windowHeight}`;
    if (force || slot !== shown || nextSize !== size) {
      shown = slot;
      size = nextSize;
      field.setShape((slot?.shape ?? restShape)(space), space.left, space.top);
    } else if (slot) {
      field.moveTo(space.left, space.top);
    }
  }

  function onResize() {
    field.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    update(true);
  }
  function onScroll() {
    update();
  }
  function onPointerMove(event: PointerEvent) {
    // No toque o dedo não "paira"; ali quem responde é a onda do toque.
    if (event.pointerType !== "touch") field.setPointer({ x: event.clientX, y: event.clientY });
  }
  function onPointerLeave() {
    field.setPointer(null);
  }
  function onPointerDown(event: PointerEvent) {
    field.ripple(event.clientX, event.clientY, 6);
  }
  function onInput(event: Event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    // A onda sai de perto de onde o texto está sendo escrito.
    const box = target.getBoundingClientRect();
    const caret = Math.min(box.width - 20, 24 + target.value.length * 9);
    field.ripple(box.left + caret, box.top + Math.min(box.height / 2, 24), 3);
  }

  // O conteúdo muda de altura quando os dados chegam, e empurra o slot.
  const observer = new ResizeObserver(() => update());
  observer.observe(document.body);
  window.addEventListener("resize", onResize);
  window.addEventListener("scroll", onScroll, { passive: true, capture: true });
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onPointerLeave);
  document.addEventListener("pointerdown", onPointerDown, { passive: true });
  document.addEventListener("input", onInput, { passive: true });
  onResize();

  return {
    update,
    watch: (element: HTMLElement) => observer.observe(element),
    unwatch: (element: HTMLElement) => observer.unobserve(element),
    disconnect() {
      observer.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("input", onInput);
      field.destroy();
    },
  };
}

/** As cores vêm dos tokens (tokens.css), como em qualquer componente. */
export function readFieldRamp(): string[] {
  const style = getComputedStyle(document.documentElement);
  return Array.from({ length: 10 }, (_, i) => style.getPropertyValue(`--field-${i}`).trim());
}

export function FieldProvider({ children }: { children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Field | null>(null);
  const page = useRef<ReturnType<typeof connect> | null>(null);
  const { theme } = useTheme();
  const still = useStill();

  // A lista de slots nasce antes do canvas: as telas (filhas) montam primeiro.
  const [{ registry, slots }] = useState(() => {
    const slots: Slot[] = [];
    const registry: FieldRegistry = {
      show(slot) {
        slots.push(slot);
        page.current?.watch(slot.element);
        page.current?.update();
        return () => {
          slots.splice(slots.indexOf(slot), 1);
          page.current?.unwatch(slot.element);
          // Espera a próxima tela montar: assim a forma antiga vira a nova
          // direto, sem passar pelo descanso no meio.
          requestAnimationFrame(() => page.current?.update());
        };
      },
    };
    return { registry, slots };
  });

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    // Sem canvas (navegador muito antigo, testes), o site funciona sem o fundo.
    if (!canvas.current || !context) return;
    field.current = new Field(canvas.current, context, MAX_CELLS);
    const connected = connect(canvas.current, field.current, slots);
    page.current = connected;
    for (const slot of slots) connected.watch(slot.element);
    return () => {
      connected.disconnect();
      field.current = null;
      page.current = null;
    };
  }, [slots]);

  useEffect(() => field.current?.setStill(still), [still]);

  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    field.current?.setColors({
      ramp: readFieldRamp(),
      text: style.getPropertyValue("--text").trim(),
      light: style.getPropertyValue("--ink-light").trim(),
      dark: style.getPropertyValue("--ink-dark").trim(),
    });
  }, [theme]);

  return (
    <FieldContext value={registry}>
      <canvas
        ref={canvas}
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 size-full"
      />
      {children}
    </FieldContext>
  );
}

/**
 * Reserva um lugar para uma forma. `shape` precisa ser estável entre desenhos
 * (useMemo/useCallback ou uma função de fora do componente): quando ela muda, o
 * campo se rearranja.
 */
export function FieldSlot({
  shape,
  priority = 0,
  className,
  children,
  ...props
}: { shape: ShapeMaker; priority?: number } & React.ComponentProps<"div">) {
  const element = useRef<HTMLDivElement>(null);
  const registry = useContext(FieldContext);

  useLayoutEffect(() => {
    if (!registry || !element.current) return;
    return registry.show({ element: element.current, shape, priority });
  }, [registry, shape, priority]);

  return (
    <div ref={element} className={cn("relative", className)} {...props}>
      {children}
    </div>
  );
}

/** Telas estreitas usam menos quadradinhos; quem calcula a escala precisa saber. */
export function useSmallScreen(): boolean {
  return useMediaQuery(`(max-width: ${SMALL_SCREEN - 1}px)`);
}

/** Quantas linhas cada quadradinho representa nesta tela. */
export function useRowsEach(rowCount: number): number {
  return rowsPerCell(rowCount, useSmallScreen() ? MAX_CELLS_SMALL_SCREEN : MAX_CELLS);
}
