import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { loadYouTubeAPI } from "./youtube";

// "24/7 Lofi Radio | Rainy Cafe & Cozy Ocean Beats"
const STREAM_ID = "zBRFf8gAsR8";

type Status = "loading" | "paused" | "playing" | "error";

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YT.Player | null>(null);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    const host = hostRef.current!;
    let cancelled = false;
    let player: YT.Player | undefined;

    loadYouTubeAPI().then(
      (YT) => {
        if (cancelled) return;
        // YT.Player swaps its target for an iframe, so hand it a node React doesn't own.
        const target = document.createElement("div");
        host.append(target);
        player = new YT.Player(target, {
          width: 0,
          height: 0,
          videoId: STREAM_ID,
          playerVars: { playsinline: 1 },
          events: {
            onReady: () => {
              playerRef.current = player!;
              setStatus("paused");
            },
            onStateChange: ({ data }) => {
              if (
                data === YT.PlayerState.PLAYING ||
                data === YT.PlayerState.BUFFERING
              ) {
                setStatus("playing");
              } else if (
                data === YT.PlayerState.PAUSED ||
                data === YT.PlayerState.ENDED
              ) {
                setStatus("paused");
              }
            },
            onError: () => setStatus("error"),
          },
        });
      },
      () => {
        if (!cancelled) setStatus("error");
      },
    );

    return () => {
      cancelled = true;
      playerRef.current = null;
      player?.destroy();
      host.replaceChildren();
    };
  }, []);

  function toggle() {
    const player = playerRef.current;
    if (!player) return;
    if (status === "playing") {
      player.pauseVideo();
      setStatus("paused");
    } else {
      player.playVideo();
      setStatus("playing");
    }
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

  const playing = status === "playing";

  return (
    <main>
      <div ref={hostRef} className="player" aria-hidden="true" />
      {status === "error" ? (
        <p className="error">The stream is unavailable right now.</p>
      ) : (
        <button
          type="button"
          className="toggle"
          onClick={toggle}
          disabled={status === "loading"}
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
      )}
    </main>
  );
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function PlayIcon() {
  return (
    <Icon>
      <polygon points="5 3 19 12 5 21 5 3" />
    </Icon>
  );
}

function PauseIcon() {
  return (
    <Icon>
      <rect x="6" y="4" width="4" height="16" />
      <rect x="14" y="4" width="4" height="16" />
    </Icon>
  );
}
