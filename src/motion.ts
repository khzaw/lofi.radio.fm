import { useEffect, useRef, type RefObject } from "react";

const reducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

// 33⅓ rpm is exactly 200° a second.
const SPEED = 200;
// Time constants (seconds) for the platter spinning up and coasting down.
const SPIN_UP = 0.3;
const SPIN_DOWN = 0.55;

/** Turns `ref` like a platter: eases up to 33⅓ rpm while `spinning`, coasts to a stop after. */
export function usePlatter(
  ref: RefObject<SVGGElement | null>,
  spinning: boolean,
) {
  const motion = useRef({ angle: 0, velocity: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;

    const m = motion.current;
    const target = spinning ? SPEED : 0;
    const tau = spinning ? SPIN_UP : SPIN_DOWN;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      m.velocity += (target - m.velocity) * (1 - Math.exp(-dt / tau));
      if (!spinning && m.velocity < 0.5) {
        m.velocity = 0;
        return;
      }
      m.angle = (m.angle + m.velocity * dt) % 360;
      el.style.transform = `rotate(${m.angle}deg)`;
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [ref, spinning]);
}

/**
 * Swings `ref` around `center` (in `space`'s own coordinates) so it faces the
 * pointer, gliding there rather than snapping. Only for a mouse or trackpad.
 */
export function useFollowPointer(
  ref: RefObject<SVGGElement | null>,
  space: RefObject<SVGGElement | null>,
  center: { x: number; y: number },
  rest: number,
) {
  useEffect(() => {
    const el = ref.current;
    const root = space.current;
    if (!el || !root) return;
    el.style.transform = "";
    if (reducedMotion()) return;
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let angle = rest;
    let target = rest;
    let frame = 0;
    let last = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const delta = ((target - angle + 540) % 360) - 180;
      angle += delta * (1 - Math.exp(-dt / 0.35));
      el.style.transform = `rotate(${angle - rest}deg)`;
      frame = Math.abs(delta) > 0.05 ? requestAnimationFrame(tick) : 0;
    };

    const onMove = (event: PointerEvent) => {
      // Measured in the drawing's coordinates, so it holds however the drawing is turned.
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
        root.getScreenCTM()!.inverse(),
      );
      target = (Math.atan2(p.y - center.y, p.x - center.x) * 180) / Math.PI;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onMove);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, [ref, space, center.x, center.y, rest]);
}
