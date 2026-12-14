import { useEffect, useId, useRef, type RefObject } from "react";

// Geometry, in viewBox units.
const RECORD = { cx: 260, cy: 270, r: 232 };
const LABEL_R = 78;
const TRACK_GAPS = [104, 136, 166, 194, 216];

// 33⅓ rpm is exactly 200° a second.
const SPEED = 200;
// Time constants (seconds) for the platter spinning up and coasting down.
const SPIN_UP = 0.3;
const SPIN_DOWN = 0.55;

/** Turns `ref` like a platter: eases up to 33⅓ rpm while `spinning`, coasts to a stop after. */
function usePlatter(
  ref: RefObject<SVGGElement | null>,
  spinning: boolean,
) {
  const motion = useRef({ angle: 0, velocity: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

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

export function Turntable({ playing }: { playing: boolean }) {
  const record = useRef<SVGGElement>(null);
  usePlatter(record, playing);

  const id = useId();
  const top = `${id}-top`;
  const bottom = `${id}-bottom`;
  const { cx, cy, r } = RECORD;

  return (
    <svg viewBox="0 0 600 560" aria-hidden="true">
      <rect className="plinth" width="600" height="560" rx="24" />
      <circle className="platter" cx={cx} cy={cy} r={r + 7} />

      <g ref={record} className="record">
        <circle className="vinyl" cx={cx} cy={cy} r={r} />
        {TRACK_GAPS.map((gap) => (
          <circle key={gap} className="groove" cx={cx} cy={cy} r={gap} />
        ))}
        <circle className="label" cx={cx} cy={cy} r={LABEL_R} />
        <circle className="label-ring" cx={cx} cy={cy} r={54} />
        <path id={top} d={arc(cx, cy, 62, true)} fill="none" />
        <path id={bottom} d={arc(cx, cy, 71, false)} fill="none" />
        <text className="label-text">
          <textPath href={`#${top}`} startOffset="50%" textAnchor="middle">
            lofi radio
          </textPath>
        </text>
        <text className="label-text label-text--small">
          <textPath href={`#${bottom}`} startOffset="50%" textAnchor="middle">
            33⅓ rpm
          </textPath>
        </text>
        <circle className="label-dot" cx={cx - 40} cy={cy} r={3} />
      </g>

      {/* Light falling on the record stays put while the record turns under it. */}
      <path className="sheen" d={sheen(cx, cy, LABEL_R + 8, r - 4, -62, -38)} />
      <path className="sheen" d={sheen(cx, cy, LABEL_R + 8, r - 4, 118, 142)} />
      <circle className="spindle" cx={cx} cy={cy} r={5} />

      <circle className="arm-base" cx="520" cy="110" r="32" />
      <circle className="arm-rest" cx="520" cy="300" r="9" />
      <g className="arm">
        <rect
          className="counterweight"
          x="506"
          y="30"
          width="28"
          height="44"
          rx="6"
        />
        <path className="arm-tube" d="M520 70 V330 C520 360 514 380 500 400" />
        <g transform="translate(500 400) rotate(35)">
          <rect
            className="headshell"
            x="-9"
            y="-4"
            width="18"
            height="38"
            rx="3"
          />
          <rect
            className="headshell"
            x="9"
            y="6"
            width="12"
            height="4"
            rx="2"
          />
        </g>
      </g>
      <circle className="arm-cap" cx="520" cy="110" r="12" />

      <g className="controls">
        <g className="key">
          <circle className="knob" cx="452" cy="512" r="17" />
          {playing ? (
            <path className="key-glyph" d="M446 505 v14 M458 505 v14" />
          ) : (
            <path
              className="key-glyph key-glyph--fill"
              d="M447 504 L460 512 L447 520 Z"
            />
          )}
        </g>
        <circle className="knob" cx="498" cy="512" r="13" />
        <path className="knob-tick" d="M498 512 L491 505" />
        <circle className="knob" cx="538" cy="512" r="13" />
        <path className="knob-tick" d="M538 512 L545 505" />
      </g>
    </svg>
  );
}

/** A semicircle for text to sit on: over the top (left to right), or under the bottom. */
function arc(cx: number, cy: number, r: number, over: boolean) {
  return `M ${cx - r} ${cy} A ${r} ${r} 0 0 ${over ? 1 : 0} ${cx + r} ${cy}`;
}

/** A ring segment between radii r1 and r2, from angle a1 to a2 in degrees. */
function sheen(
  cx: number,
  cy: number,
  r1: number,
  r2: number,
  a1: number,
  a2: number,
) {
  const pt = (r: number, a: number) => {
    const rad = (a * Math.PI) / 180;
    return `${(cx + r * Math.cos(rad)).toFixed(2)} ${(cy + r * Math.sin(rad)).toFixed(2)}`;
  };
  return [
    `M ${pt(r1, a1)}`,
    `L ${pt(r2, a1)}`,
    `A ${r2} ${r2} 0 0 1 ${pt(r2, a2)}`,
    `L ${pt(r1, a2)}`,
    `A ${r1} ${r1} 0 0 0 ${pt(r1, a1)}`,
    "Z",
  ].join(" ");
}
