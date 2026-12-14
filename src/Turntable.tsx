import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
} from "react";
import { useFollowPointer, usePlatter } from "./motion";

// Geometry, in viewBox units.
const RECORD = { cx: 260, cy: 270, r: 232 };
const CENTER = { x: RECORD.cx, y: RECORD.cy };
const LABEL_R = 78;
const PIVOT = { x: 520, y: 110 };

// Fine grooves, in bands with smooth gaps between the tracks.
const TRACKS = [
  [94, 122],
  [127, 154],
  [159, 188],
  [193, 214],
  [219, 228],
];
const GROOVES = TRACKS.flatMap(([from, to]) =>
  Array.from(
    { length: Math.floor((to - from) / 2.4) + 1 },
    (_, i) => from + i * 2.4,
  ),
);

// Stroboscope dots around the platter's rim.
const STROBE = Array.from({ length: 120 }, (_, i) => (i * 360) / 120);

// Light on the vinyl: stepped bands, brightest in the middle.
const SHEEN = [
  [22, 0.022],
  [12, 0.028],
  [4.5, 0.035],
];

const KEY_R = 19; // the start/stop key's radius

/**
 * The drawing is a landscape turntable. On tall screens it turns a quarter so the
 * record sits on top, and the plinth hugs the record to give it more of the width.
 * Everything inside `scene` keeps the landscape coordinates either way.
 */
const LAYOUTS = {
  landscape: {
    viewBox: [0, 0, 600, 560],
    plinth: { y: 0, height: 560 },
    scene: undefined,
    toScreen: (x: number, y: number) => [x, y],
    light: -50, // where the light falls before the pointer moves: upper right
    key: { x: 526, y: 500 }, // the start/stop key, bottom right
    led: { x: 492, y: 500 }, // its power light, just before it
  },
  portrait: {
    viewBox: [0, 0, 512, 600],
    plinth: { y: 14, height: 512 },
    scene: "translate(526 0) rotate(90)",
    toScreen: (x: number, y: number) => [526 - y, x],
    light: -140,
    key: { x: 552, y: 476 }, // bottom left, clear of the arm
    led: { x: 518, y: 476 },
  },
} as const;

type Orientation = keyof typeof LAYOUTS;
const PORTRAIT = "(max-aspect-ratio: 4/5)";

function useOrientation(): Orientation {
  return useSyncExternalStore(
    (onChange) => {
      const query = matchMedia(PORTRAIT);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => (matchMedia(PORTRAIT).matches ? "portrait" : "landscape"),
  );
}

// Tonearm angles, in degrees clockwise from its rest.
const REST = 0;
const LEAD_IN = 18; // where the arm cues itself
const ON_RECORD = 9; // past this the stylus is over the vinyl
const INNERMOST = 32; // just short of the label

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
  const orientation = useOrientation();
  const layout = LAYOUTS[orientation];
  const scene = useRef<SVGGElement>(null);
  const spin = useRef<SVGGElement>(null);
  const light = useRef<SVGGElement>(null);
  usePlatter(spin, playing);
  useFollowPointer(light, scene, CENTER, layout.light);

  // Where the stylus sits while playing: the lead-in, or wherever it was last dropped.
  const [cue, setCue] = useState(LEAD_IN);
  const [dragAngle, setDragAngle] = useState<number | null>(null);
  const [swinging, setSwinging] = useState(false);
  const arm = useRef<SVGGElement>(null);
  const grab = useRef<Grab | null>(null);

  const angle = dragAngle ?? (playing ? cue : REST);
  const lifted = dragAngle !== null || swinging;

  useEffect(() => {
    const el = arm.current!;
    // The arm is raised for as long as it travels on its own.
    const up = () => setSwinging(true);
    const down = () => setSwinging(false);
    // A finger on the arm moves the arm, not the page. Browsers ignore touch-action
    // on shapes inside an SVG, so without this a drag turns into a pan and is cancelled.
    const hold = (event: TouchEvent) => event.preventDefault();
    el.addEventListener("transitionrun", up);
    el.addEventListener("transitionend", down);
    el.addEventListener("touchstart", hold, { passive: false });
    return () => {
      el.removeEventListener("transitionrun", up);
      el.removeEventListener("transitionend", down);
      el.removeEventListener("touchstart", hold);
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
      scene.current!.getScreenCTM()!.inverse(),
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
  const [vx, vy, vw, vh] = layout.viewBox;
  const { key, led } = layout;
  const [keyX, keyY] = layout.toScreen(key.x, key.y);
  const keyStyle = {
    left: `${((keyX - KEY_R - vx) / vw) * 100}%`,
    top: `${((keyY - KEY_R - vy) / vh) * 100}%`,
    width: `${((2 * KEY_R) / vw) * 100}%`,
  };

  return (
    <div
      className="deck"
      data-playing={playing || undefined}
      data-disabled={disabled || undefined}
      data-dragging={dragAngle !== null || undefined}
      data-lifted={lifted || undefined}
      data-orientation={orientation}
    >
      <svg viewBox={layout.viewBox.join(" ")} aria-hidden="true">
        <g ref={scene} transform={layout.scene}>
          <rect
            className="plinth"
            y={layout.plinth.y}
            width="600"
            height={layout.plinth.height}
            rx="28"
          />
          <rect
            className="plinth-edge"
            x="0.5"
            y={layout.plinth.y + 0.5}
            width="599"
            height={layout.plinth.height - 1}
            rx="27.5"
          />
          <circle className="platter" cx={cx} cy={cy} r={r + 8} />

          <g className="record" onClick={toggle}>
            <circle className="vinyl" cx={cx} cy={cy} r={r} />
            <g className="grooves">
              {GROOVES.map((g) => (
                <circle key={g} cx={cx} cy={cy} r={g} />
              ))}
            </g>

            {/* Everything printed on the record or platter turns; the grooves look the same either way. */}
            <g ref={spin} className="spin">
              {STROBE.map((a) => (
                <circle
                  key={a}
                  className="strobe"
                  cx={cx + (r + 4.5) * Math.cos((a * Math.PI) / 180)}
                  cy={cy + (r + 4.5) * Math.sin((a * Math.PI) / 180)}
                  r="1.1"
                />
              ))}
              <g
                transform={
                  orientation === "portrait"
                    ? `rotate(-90 ${cx} ${cy})`
                    : undefined
                }
              >
                <circle className="label" cx={cx} cy={cy} r={LABEL_R} />
                <circle
                  className="label-line"
                  cx={cx}
                  cy={cy}
                  r={LABEL_R - 5}
                />
                <circle className="label-line" cx={cx} cy={cy} r={28} />
                <path id={top} d={arc(cx, cy, 58, true)} fill="none" />
                <path id={bottom} d={arc(cx, cy, 66, false)} fill="none" />
                <text className="label-title">
                  <textPath
                    href={`#${top}`}
                    startOffset="50%"
                    textAnchor="middle"
                  >
                    lofi radio
                  </textPath>
                </text>
                <text className="label-small">
                  <textPath
                    href={`#${bottom}`}
                    startOffset="50%"
                    textAnchor="middle"
                  >
                    side a{"\u2003\u2003"}33⅓ rpm
                  </textPath>
                </text>
              </g>
            </g>
          </g>

          <g ref={light} className="light">
            {[layout.light, layout.light + 180].map((axis) =>
              SHEEN.map(([half, opacity]) => (
                <path
                  key={`${axis}-${half}`}
                  d={ring(cx, cy, LABEL_R + 6, r - 3, axis - half, axis + half)}
                  fillOpacity={opacity}
                />
              )),
            )}
          </g>
          <circle className="spindle" cx={cx} cy={cy} r="4.5" />

          <circle className="arm-base" cx={PIVOT.x} cy={PIVOT.y} r="36" />
          <circle className="arm-bearing" cx={PIVOT.x} cy={PIVOT.y} r="25" />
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
                d="M520 150 V318 C520 356 512 378 498 398 L478 430"
              />
            </g>
          </g>
          <circle className="arm-cap" cx={PIVOT.x} cy={PIVOT.y} r="11" />
          <circle className="arm-cap-dot" cx={PIVOT.x} cy={PIVOT.y} r="4" />

          <circle className="led" cx={led.x} cy={led.y} r="3" />
          <g className="key">
            <circle className="key-face" cx={key.x} cy={key.y} r={KEY_R} />
            {/* Glyphs stay upright on screen, whichever way the deck is turned. */}
            <g
              transform={
                orientation === "portrait"
                  ? `rotate(-90 ${key.x} ${key.y})`
                  : undefined
              }
            >
              {playing ? (
                <path
                  className="key-glyph"
                  d={`M${key.x - 5} ${key.y - 6} v12 M${key.x + 5} ${key.y - 6} v12`}
                />
              ) : (
                <path
                  className="key-glyph key-glyph--fill"
                  d={`M${key.x - 4} ${key.y - 6.5} L${key.x + 7} ${key.y} L${key.x - 4} ${key.y + 6.5} Z`}
                />
              )}
            </g>
          </g>
        </g>
      </svg>

      <button
        type="button"
        className="key-button"
        style={keyStyle}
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
        x="505"
        y="24"
        width="30"
        height="48"
        rx="7"
      />
      <path className="counterweight-ring" d="M505 38 H535 M505 44 H535" />
      <path className="arm-tube" d="M520 72 V318 C520 356 512 378 498 398" />
      <g transform="translate(498 398) rotate(35)">
        <path
          className="headshell"
          d="M-7 -3 H7 L10 34 Q10 37 7 37 H-7 Q-10 37 -10 34 Z"
        />
        <rect
          className="cartridge"
          x="-5.5"
          y="20"
          width="11"
          height="13"
          rx="1.5"
        />
        <path className="finger-lift" d="M8 10 Q16 9 19 3" />
      </g>
    </>
  );
}

/** A semicircle for text to sit on: over the top (left to right), or under the bottom. */
function arc(cx: number, cy: number, r: number, over: boolean) {
  return `M ${cx - r} ${cy} A ${r} ${r} 0 0 ${over ? 1 : 0} ${cx + r} ${cy}`;
}

/** A ring segment between radii r1 and r2, from angle a1 to a2 in degrees. */
function ring(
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
