import { useEffect, useEffectEvent } from "react";
import { Turntable } from "./Turntable";
import { useRadio } from "./useRadio";

// "24/7 Lofi Radio | Rainy Cafe & Cozy Ocean Beats"
const STREAM_ID = "zBRFf8gAsR8";

export default function App() {
  const { hostRef, status, play, pause } = useRadio(STREAM_ID);
  // Reconnecting keeps the record turning: the listener still wants music.
  const playing = status === "playing" || status === "reconnecting";

  function toggle() {
    if (playing) pause();
    else play();
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    // A focused button already toggles on Space/Enter by itself.
    if (event.target instanceof HTMLButtonElement) return;
    if (event.key === " " || event.key.toLowerCase() === "k") {
      event.preventDefault();
      toggle();
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <main>
      <div ref={hostRef} className="player" aria-hidden="true" />
      <button
        type="button"
        className="deck"
        onClick={toggle}
        disabled={status === "loading"}
        aria-label={playing ? "Pause" : "Play"}
        data-playing={playing || undefined}
      >
        <Turntable playing={playing} />
      </button>
      <p className="status" aria-live="polite">
        {status === "reconnecting" && "Lost the stream. Reconnecting…"}
        {status === "unavailable" &&
          "Can’t reach the stream. Press play to try again."}
      </p>
    </main>
  );
}
