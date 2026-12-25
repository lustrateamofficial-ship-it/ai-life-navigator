import { useEffect, useRef } from "react";
import { SCENE_H, SCENE_W, drawScene, drawSageHead, sceneVariant, type SageState } from "./mentorScene";

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// Общий цикл рисования: примерно 12 кадров в секунду, на скрытой вкладке стоит. При «уменьшении движения» рисуется один кадр.
function useLoop(draw: (t: number) => void, deps: unknown[]) {
  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      if (now - last >= 80 && !document.hidden) {
        last = now;
        draw((now - start) / 1000);
      }
      raf = requestAnimationFrame(frame);
    };
    draw(0.6);
    if (!reducedMotion()) raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// Комната мудреца крупно: для зала.
export function SageScene({ state }: { state: SageState }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const variant = useRef(sceneVariant());
  useLoop((t) => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, SCENE_W, SCENE_H);
    drawScene(ctx, t, variant.current, state);
  }, [state]);
  return <canvas ref={ref} className="sage-scene" width={SCENE_W} height={SCENE_H} data-state={state} role="img" aria-label="Наставник сидит среди книг" />;
}

// Лицо мудреца в круге: для шапки чата.
export function SageFace({ state }: { state: SageState }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLoop((t) => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) drawSageHead(ctx, state, t);
  }, [state]);
  return <canvas ref={ref} className="sage-face" width={28} height={28} data-state={state} aria-hidden="true" />;
}
