"use client";

/**
 * O menu do site: uma barra embaixo com um histograma em cima dela (ADR-0023).
 *
 * As barras sobem na seção atual e debaixo do ponteiro. Elas são só desenho
 * (aria-hidden): quem diz onde a pessoa está é o aria-current do link.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { readFieldRamp } from "@/components/field/field";
import { inkIndex } from "@/components/field/engine";
import { isActive, PRIMARY_NAV } from "@/components/layout/navigation";
import { useStill } from "@/hooks/use-motion";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n";

const BARS_HEIGHT = 54;
const PITCH = 7;

/** Um sino de altura 1 em volta de `center`. */
const bell = (x: number, center: number, width: number) => Math.exp(-(((x - center) / width) ** 2));

/**
 * Desenha as barras num canvas pequeno. O laço só roda enquanto algo muda: os
 * valores se aproximam do alvo e, quando chegam, ele para.
 */
function useNavBars(pathname: string) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const still = useStill();
  const { theme } = useTheme();
  // Onde está a seção atual e o ponteiro, de 0 a 1 na largura, e a força de cada um.
  const bars = useRef({ current: 0.5, currentPower: 0, pointer: 0.5, pointerPower: 0 });
  const hovered = useRef<number | null>(null);
  const start = useRef<() => void>(() => {});

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    const element = canvas.current;
    if (!context || !element) return;
    const ramp = readFieldRamp();
    let frame = 0;

    const draw = () => {
      frame = 0;
      const width = element.clientWidth;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      if (element.width !== Math.round(width * ratio)) element.width = Math.round(width * ratio);
      element.height = BARS_HEIGHT * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);

      const active = list.current?.querySelector<HTMLElement>('[aria-current="page"]');
      const state = bars.current;
      const target = {
        current: state.current,
        currentPower: active ? 1 : 0,
        pointer: hovered.current ?? state.pointer,
        pointerPower: hovered.current === null ? 0 : 1,
      };
      if (active) {
        const box = active.getBoundingClientRect();
        target.current = (box.left + box.width / 2 - element.getBoundingClientRect().left) / width;
      }
      let moving = false;
      for (const key of Object.keys(target) as (keyof typeof target)[]) {
        const distance = target[key] - state[key];
        if (still || Math.abs(distance) < 0.001) state[key] = target[key];
        else {
          state[key] += distance * 0.15;
          moving = true;
        }
      }

      context.clearRect(0, 0, width, BARS_HEIGHT);
      const columns = Math.floor(width / PITCH);
      for (let column = 0; column < columns; column++) {
        const at = (column + 0.5) / columns;
        const height =
          1 +
          5.6 * state.currentPower * bell(at, state.current, 0.042) +
          5.2 * state.pointerPower * bell(at, state.pointer, 0.06);
        context.fillStyle = ramp[inkIndex(at)]!;
        for (let row = 0; row < Math.min(7, Math.floor(height)); row++) {
          context.fillRect(
            column * PITCH,
            BARS_HEIGHT - (row + 1) * PITCH,
            PITCH - 1.6,
            PITCH - 1.6,
          );
        }
      }
      if (moving) frame = requestAnimationFrame(draw);
    };
    start.current = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    start.current();
    window.addEventListener("resize", start.current);
    const scroller = list.current;
    scroller?.addEventListener("scroll", start.current, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", start.current);
      scroller?.removeEventListener("scroll", start.current);
      start.current = () => {};
    };
  }, [pathname, still, theme]);

  function onPointer(event: React.PointerEvent | null) {
    const box = canvas.current?.getBoundingClientRect();
    hovered.current =
      event && box && event.pointerType !== "touch" ? (event.clientX - box.left) / box.width : null;
    start.current();
  }
  return { canvas, list, onPointer };
}

export function BottomNav() {
  const { t } = useI18n();
  const pathname = usePathname();
  const { canvas, list, onPointer } = useNavBars(pathname);

  // No celular o menu rola para o lado: a seção atual vem para o meio.
  useEffect(() => {
    const active = list.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const scroller = list.current;
    if (!active || !scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    scroller.scrollTo({
      left: active.offsetLeft + active.offsetWidth / 2 - scroller.clientWidth / 2,
    });
  }, [pathname, list]);

  return (
    <nav
      aria-label={t("Main")}
      onPointerMove={onPointer}
      onPointerLeave={() => onPointer(null)}
      className="fixed bottom-0 left-1/2 z-40 w-full -translate-x-1/2 md:bottom-5 md:w-[min(960px,calc(100%-3rem))]"
    >
      {/* O conteúdo que rola some antes de passar por baixo do menu; as laterais são macias. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute -inset-x-24 -top-20 -bottom-8 -z-10 bg-linear-to-b from-transparent to-bg to-65% md:[mask-image:linear-gradient(to_right,transparent,black_11%,black_89%,transparent)]",
          // Sobre as faixas coloridas dos agentes, a cor do fundo viraria uma mancha.
          isActive(pathname, "/agents") && "hidden",
        )}
      />
      <canvas
        ref={canvas}
        aria-hidden
        style={{ height: BARS_HEIGHT }}
        className="pointer-events-none absolute bottom-full left-0 w-full"
      />
      <ul
        ref={list}
        className="flex h-16 [scrollbar-width:none] items-stretch overflow-x-auto bg-surface pr-2 pl-1 md:grid md:h-[58px] md:grid-cols-7 md:rounded-d md:pr-4 md:pl-2 md:[--d:29px]"
      >
        {PRIMARY_NAV.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href} className="shrink-0 md:shrink">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-full items-center justify-center px-3.5 text-base whitespace-nowrap transition-colors duration-200 focus-visible:-outline-offset-3 md:px-1",
                  active ? "font-semibold text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {t(item.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
