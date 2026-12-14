import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";

// Geometry, in viewBox units.
const RECORD = { cx: 260, cy: 270, r: 232 };
const LABEL_R = 78;
const TRACK_GAPS = [104, 136, 166, 194, 216];
const PIVOT = { x: 520, y: 110 };

// Tonearm angles, in degrees clockwise from its rest.
const REST = 0;
const LEAD_IN = 18; // where the arm cues itself
const ON_RECORD = 9; // past this the stylus is over the vinyl
const INNERMOST = 32; // just short of the label

// 33⅓ rpm is exactly 200° a second.
const SPEED = 200;
// Time constants (seconds) for the platter spinning up and coasting down.
const SPIN_UP = 0.3;
const SPIN_DOWN = 0.55;

/** Turns `ref` like a platter: eases up to 33⅓ rpm while `spinning`, coasts to a stop after. */
function usePlatter(ref: RefObject<SVGGElement | null>, spinning: boolean) {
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

type Grab = {
  pointerAngle: number;
  armAngle: number;
  x: number;
  y: number;
  moved: boolean;
};

type Props = {
  playing: boolean;
  disabled: boolean;
  onPlay: () => void;
  onPause: () => void;
};

export function Turntable({ playing, disabled, onPlay, onPause }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const record = useRef<SVGGElement>(null);
  usePlatter(record, playing);

  // Where the stylus sits while playing: the lead-in, or wherever it was last dropped.
  const [cue, setCue] = useState(LEAD_IN);
  const [dragAngle, setDragAngle] = useState<number | null>(null);
  const [swinging, setSwinging] = useState(false);
  const arm = useRef<SVGGElement>(null);
  const grab = useRef<Grab | null>(null);

  const angle = dragAngle ?? (playing ? cue : REST);
  const lifted = dragAngle !== null || swinging;

  // The arm is raised for as long as it travels on its own.
  useEffect(() => {
    const el = arm.current!;
    const up = () => setSwinging(true);
    const down = () => setSwinging(false);
    el.addEventListener("transitionrun", up);
    el.addEventListener("transitionend", down);
    return () => {
      el.removeEventListener("transitionrun", up);
      el.removeEventListener("transitionend", down);
    };
  }, []);

  function toggle() {
    if (disabled) return;
    if (playing) onPause();
    else onPlay();
  }

  /** Where the arm is right now, even halfway through a swing. */
  function currentAngle() {
    const { a, b } = new DOMMatrix(getComputedStyle(arm.current!).transform);
    return (Math.atan2(b, a) * 180) / Math.PI;
  }

  /** The pointer's direction from the pivot, in degrees. */
  function pointerAngle(event: PointerEvent) {
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
    return (Math.atan2(p.y - PIVOT.y, p.x - PIVOT.x) * 180) / Math.PI;
  }

  function onArmDown(event: PointerEvent<SVGGElement>) {
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grab.current = {
      pointerAngle: pointerAngle(event),
      armAngle: currentAngle(),
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
  }

  function onArmMove(event: PointerEvent<SVGGElement>) {
    const g = grab.current;
    if (!g) return;
    if (!g.moved) {
      if (Math.hypot(event.clientX - g.x, event.clientY - g.y) < 4) return;
      g.moved = true;
      // Lifting the needle stops the music.
      if (playing) onPause();
    }
    const delta = ((pointerAngle(event) - g.pointerAngle + 540) % 360) - 180;
    setDragAngle(Math.min(Math.max(g.armAngle + delta, REST), INNERMOST));
  }

  function onArmUp() {
    const g = grab.current;
    if (!g) return;
    grab.current = null;
    if (!g.moved) {
      toggle();
      return;
    }
    const at = dragAngle ?? REST;
    setDragAngle(null);
    if (at >= ON_RECORD) {
      setCue(at);
      onPlay();
    }
  }

  function onArmCancel() {
    grab.current = null;
    setDragAngle(null);
  }

  const id = useId();
  const top = `${id}-top`;
  const bottom = `${id}-bottom`;
  const { cx, cy, r } = RECORD;
  const armTransform = { transform: `rotate(${angle}deg)` };

  return (
    <div
      className="deck"
      data-playing={playing || undefined}
      data-disabled={disabled || undefined}
      data-dragging={dragAngle !== null || undefined}
      data-lifted={lifted || undefined}
    >
      <svg ref={svg} viewBox="0 0 600 560" aria-hidden="true">
        <rect className="plinth" width="600" height="560" rx="24" />
        <circle className="platter" cx={cx} cy={cy} r={r + 7} />

        <g ref={record} className="record" onClick={toggle}>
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
        <path
          className="sheen"
          d={sheen(cx, cy, LABEL_R + 8, r - 4, -62, -38)}
        />
        <path
          className="sheen"
          d={sheen(cx, cy, LABEL_R + 8, r - 4, 118, 142)}
        />
        <circle className="spindle" cx={cx} cy={cy} r={5} />

        <circle className="arm-base" cx={PIVOT.x} cy={PIVOT.y} r="32" />
        <circle className="arm-rest" cx="520" cy="300" r="9" />
        <g className="arm-shadow">
          <g className="arm-turn" style={armTransform}>
            <ArmShape />
          </g>
        </g>
        <g
          ref={arm}
          className="arm-turn arm"
          style={armTransform}
          onPointerDown={onArmDown}
          onPointerMove={onArmMove}
          onPointerUp={onArmUp}
          onPointerCancel={onArmCancel}
        >
          <g className="arm-lift">
            <ArmShape />
            <path
              className="arm-hit"
              d="M520 150 V330 C520 360 514 380 500 400 L476 436"
            />
          </g>
        </g>
        <circle className="arm-cap" cx={PIVOT.x} cy={PIVOT.y} r="12" />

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
      </svg>

      <button
        type="button"
        className="key-button"
        onClick={toggle}
        disabled={disabled}
        aria-label={playing ? "Pause" : "Play"}
      />
    </div>
  );
}

function ArmShape() {
  return (
    <>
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
        <rect className="headshell" x="9" y="6" width="12" height="4" rx="2" />
      </g>
    </>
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
