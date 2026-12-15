import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useFollowPointer, usePlatter } from "./motion";

// Geometry, in the drawing's own units: the deck is WIDTH across, however big it is shown.
// index.css places the disc and lights the parts in the same units, as var(--u).
const WIDTH = 620;
const HEIGHT = 540;
const PLATTER_R = 240; // the disc's drawings are centred on the spindle
const SPINDLE = { x: 268, y: 270 };
const LABEL_R = 78;
const PIVOT = { x: 542, y: 112 };
const KEY = { x: 548, y: 478, r: 22 }; // the start/stop key
const LAMP = { x: 508, y: 478 }; // its power light
const LIGHT = -52; // where the light falls before the pointer moves: upper right

// Fine grooves, in bands with smooth gaps between the tracks. No two are quite alike.
const TRACKS = [
  [95, 121],
  [126, 154],
  [159, 187],
  [192, 211],
  [216, 225],
];
const GROOVES = TRACKS.flatMap(([from, to]) =>
  Array.from({ length: Math.floor((to - from) / 2) + 1 }, (_, i) => ({
    r: from + i * 2,
    opacity: 0.4 + 0.6 * (((i * 37) % 11) / 10),
  })),
);

// Tonearm angles, in degrees clockwise from its rest.
const REST = 0;
const LEAD_IN = 16; // where the arm cues itself
const ON_RECORD = 10; // past this the stylus is over the vinyl
const INNERMOST = 35; // just short of the label

type Grab = {
  pointerAngle: number;
  armAngle: number;
  x: number;
  y: number;
  moved: boolean;
};

type Props = {
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
};

export function Turntable({ playing, onPlay, onPause }: Props) {
  const drawing = useRef<SVGSVGElement>(null);
  const spin = useRef<SVGSVGElement>(null);
  const light = useRef<HTMLDivElement>(null);
  usePlatter(spin, playing);
  useFollowPointer(light, LIGHT);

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
      drawing.current!.getScreenCTM()!.inverse(),
    );
    return (Math.atan2(p.y - PIVOT.y, p.x - PIVOT.x) * 180) / Math.PI;
  }

  function onArmDown(event: PointerEvent<SVGGElement>) {
    if (event.button !== 0) return;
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

  const armTransform = { transform: `rotate(${angle}deg)` };
  const viewBox = `0 0 ${WIDTH} ${HEIGHT}`;
  const discBox = [-PLATTER_R, -PLATTER_R, 2 * PLATTER_R, 2 * PLATTER_R].join(
    " ",
  );
  const keyStyle = {
    left: `${((KEY.x - KEY.r) / WIDTH) * 100}%`,
    top: `${((KEY.y - KEY.r) / HEIGHT) * 100}%`,
    width: `${((2 * KEY.r) / WIDTH) * 100}%`,
  };

  return (
    <div
      className="deck"
      data-playing={playing || undefined}
      data-dragging={dragAngle !== null || undefined}
      data-lifted={lifted || undefined}
    >
      <div className="plinth" />

      {/* Bottom to top. Only the label and the platter's dots turn: the rest of a record
          looks the same at any angle, so the browser never has to redraw it. */}
      <div className="disc" onClick={toggle}>
        <div className="vinyl" />
        <div
          ref={light}
          className="light"
          style={{ transform: `rotate(${LIGHT}deg)` }}
        />
        <svg className="grooves" viewBox={discBox} aria-hidden="true">
          {GROOVES.map(({ r, opacity }) => (
            <circle key={r} r={r} strokeOpacity={opacity} />
          ))}
        </svg>
        <svg ref={spin} className="spin" viewBox={discBox} aria-hidden="true">
          <circle className="strobe" r={PLATTER_R - 4} pathLength={144} />
          <circle className="label" r={LABEL_R} />
          <circle className="label-line" r={LABEL_R - 5} />
          <path className="label-line" d="M-58 0 H-14 M14 0 H58" />
          <text className="label-title" y="-24">
            lofi radio
          </text>
          <text className="label-small" y="27">
            side a
          </text>
          <text className="label-small" y="41">
            33⅓ rpm
          </text>
        </svg>
      </div>

      <svg className="fixtures" viewBox={viewBox} aria-hidden="true">
        <defs>
          <linearGradient id="part" x2="0.4" y2="1">
            <stop className="part-hi" />
            <stop className="part-lo" offset="1" />
          </linearGradient>
          <linearGradient id="part-sunk" x2="0.4" y2="1">
            <stop className="part-lo" />
            <stop className="part-hi" offset="1" />
          </linearGradient>
          <linearGradient id="barrel">
            <stop className="metal-lo" />
            <stop className="metal-hi" offset="0.32" />
            <stop className="metal" offset="0.6" />
            <stop className="metal-lo" offset="1" />
          </linearGradient>
          <radialGradient id="dome" cx="0.36" cy="0.3" r="0.75">
            <stop className="metal-hi" />
            <stop className="metal" offset="0.45" />
            <stop className="metal-lo" offset="1" />
          </radialGradient>
          <radialGradient id="lamp-glow">
            <stop className="lamp-on" stopOpacity="0.55" />
            <stop className="lamp-on" offset="1" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx={SPINDLE.x} cy={SPINDLE.y} r="4.5" fill="url(#dome)" />

        <g transform={`translate(${PIVOT.x} ${PIVOT.y})`}>
          <circle className="seam" r="39" />
          <circle r="38" fill="url(#part)" />
          <circle r="28" fill="url(#part-sunk)" />
          <circle r="26" fill="url(#part)" />
        </g>
        <g transform={`translate(${PIVOT.x} 306)`}>
          <circle className="seam" r="9.5" />
          <circle r="8.5" fill="url(#part)" />
        </g>

        <g transform={`translate(${LAMP.x} ${LAMP.y})`}>
          <circle className="lamp" r="3" />
          <g className="lamp-lit">
            <circle r="13" fill="url(#lamp-glow)" />
            <circle className="lamp-bulb" r="3" />
          </g>
        </g>

        <g transform={`translate(${KEY.x} ${KEY.y})`}>
          <circle className="seam" r={KEY.r + 1.5} />
          <g className="key">
            <circle r={KEY.r} fill="url(#part-sunk)" />
            <circle r={KEY.r - 1.2} fill="url(#part)" />
            <circle className="key-hover" r={KEY.r - 1.2} />
            <path className="glyph glyph-play" d="M-4 -6.5 L7 0 L-4 6.5 Z" />
            <path className="glyph glyph-pause" d="M-4.5 -6 V6 M4.5 -6 V6" />
          </g>
        </g>
      </svg>

      <svg className="arm-shadow" viewBox={viewBox} aria-hidden="true">
        <g className="arm-turn" style={armTransform}>
          <ArmShape />
        </g>
      </svg>

      <svg ref={drawing} className="arm" viewBox={viewBox} aria-hidden="true">
        <g
          ref={arm}
          className="arm-turn arm-grip"
          style={armTransform}
          onPointerDown={onArmDown}
          onPointerMove={onArmMove}
          onPointerUp={onArmUp}
          onPointerCancel={onArmCancel}
        >
          <g className="arm-lift">
            <ArmShape />
            <path className="arm-hit" d={`M0 40 ${TUBE} L-42 320`} />
          </g>
        </g>
        <g transform={`translate(${PIVOT.x} ${PIVOT.y})`}>
          <circle r="13" fill="url(#barrel)" />
          <circle r="11" fill="url(#dome)" />
        </g>
      </svg>

      <button
        type="button"
        className="key-button"
        style={keyStyle}
        onClick={toggle}
        aria-label={playing ? "Pause" : "Play"}
      />
    </div>
  );
}

// The tonearm hangs from its pivot at 0,0; .arm-turn in index.css puts it on the deck.
const TUBE = "V206 C0 246 -8 266 -22 286";

function ArmShape() {
  return (
    <>
      {/* A round tube: dark sides, a lighter middle and a thin glint. */}
      <path className="tube tube-side" d={`M0 -50 ${TUBE}`} />
      <path className="tube tube-middle" d={`M0 -50 ${TUBE}`} />
      <path
        className="tube tube-glint"
        d={`M0 -50 ${TUBE}`}
        transform="translate(-1 -0.3)"
      />
      <rect x="-4" y="-92" width="8" height="10" rx="2" fill="url(#barrel)" />
      <rect x="-15" y="-84" width="30" height="46" rx="5" fill="url(#barrel)" />
      <path className="knurl" d="M-15 -70 H15 M-15 -66 H15 M-15 -62 H15" />
      <g transform="translate(-22 286) rotate(35)">
        <path className="finger-lift" d="M8 12 Q17 11 20 4" />
        <rect x="-4.5" y="-7" width="9" height="9" rx="2" fill="url(#barrel)" />
        <path
          d="M-6 0 H6 Q7.5 0 7.8 1.5 L10 33 Q10.2 36 7 36 H-7 Q-10.2 36 -10 33 L-7.8 1.5 Q-7.5 0 -6 0 Z"
          fill="url(#barrel)"
        />
        <rect
          className="cartridge"
          x="-6"
          y="17"
          width="12"
          height="15"
          rx="2"
        />
        <path className="screws" d="M-2.8 11 V11 M2.8 11 V11" />
      </g>
    </>
  );
}
