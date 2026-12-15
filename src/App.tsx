import { useEffect, useEffectEvent } from "react";
import { ThemeToggle } from "./ThemeToggle";
import { Turntable } from "./Turntable";
import { STATIONS } from "./stations";
import { useRadio } from "./useRadio";

export default function App() {
  const { hostRef, status, play, pause } = useRadio(STATIONS);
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
      <Turntable
        playing={playing}
        disabled={status === "loading" || status === "unavailable"}
        onPlay={play}
        onPause={pause}
      />
      <ThemeToggle />
      <p className="status" aria-live="polite">
        {status === "reconnecting" && "Finding another stream…"}
        {status === "unavailable" &&
          "Can’t load YouTube. An ad blocker may be in the way."}
      </p>
    </main>
  );
}
