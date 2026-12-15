import { useEffect, useRef, useState } from "react";
import { loadYouTubeAPI } from "./youtube";

export type RadioStatus =
  | "loading" // the player isn't ready yet
  | "paused"
  | "playing"
  | "reconnecting" // meant to be playing, finding a station that works
  | "unavailable"; // couldn't load YouTube's player; trying again

// How often to check that playback is moving, and how long it may sit still.
const WATCHDOG_MS = 5_000;
// YouTube reports brief pauses while a live stream starts up; only believe one that lasts.
const PAUSE_SETTLE_MS = 1_500;
const STALL_MS = 20_000;
const MAX_BACKOFF_MS = 60_000;

/**
 * Plays YouTube live streams through a hidden player, and keeps the music going:
 * if a station ends, errors or stalls while it should be playing, the next one
 * takes over, round and round until one works. A pause from outside (media keys,
 * headphones) is respected.
 *
 * `stations` are video IDs, best first. Pass the same array on every render.
 */
export function useRadio(stations: readonly string[]) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controls = useRef<{ play(): void; pause(): void } | null>(null);
  const [status, setStatus] = useState<RadioStatus>("loading");

  useEffect(() => {
    const host = hostRef.current!;
    let disposed = false;
    let player: YT.Player | undefined;
    let wantPlaying = false;
    let station = 0;
    let broken = false; // the current station failed; playVideo() won't help
    let failures = 0; // in a row, since something last played
    let retry: number | undefined;
    let pauseCheck: number | undefined;
    let lastTime = -1;
    let lastProgress = 0;

    function cancelRetry() {
      clearTimeout(retry);
      retry = undefined;
    }

    /** Tries again soon, waiting longer each time every station has had a turn. */
    function schedule(fn: () => void) {
      const rounds = Math.floor(failures++ / stations.length);
      cancelRetry();
      retry = window.setTimeout(
        () => {
          retry = undefined;
          if (!disposed) fn();
        },
        Math.min(1000 * 2 ** rounds, MAX_BACKOFF_MS),
      );
    }

    function playNextStation() {
      station = (station + 1) % stations.length;
      broken = false;
      lastProgress = performance.now();
      player?.loadVideoById(stations[station]);
    }

    /** The current station is no good: move on if there should be music. */
    function fail() {
      broken = true;
      if (!wantPlaying) return;
      setStatus("reconnecting");
      schedule(playNextStation);
    }

    function create(api: typeof YT) {
      // YT.Player swaps its target for an iframe, so hand it a node React doesn't own.
      const target = document.createElement("div");
      host.append(target);
      player = new api.Player(target, {
        // The regular player's tracking gets caught by ad blockers and Brave Shields.
        host: "https://www.youtube-nocookie.com",
        width: 0,
        height: 0,
        videoId: stations[station],
        playerVars: { playsinline: 1 },
        events: {
          onReady: () => {
            controls.current = { play, pause };
            setStatus("paused");
          },
          onStateChange: ({ data }) => {
            switch (data) {
              case api.PlayerState.PLAYING:
                clearTimeout(pauseCheck);
                cancelRetry();
                wantPlaying = true;
                broken = false;
                failures = 0;
                lastProgress = performance.now();
                setStatus("playing");
                break;
              case api.PlayerState.PAUSED:
                // Paused from outside the page: media keys, headphones, the OS.
                clearTimeout(pauseCheck);
                pauseCheck = window.setTimeout(() => {
                  if (disposed || !wantPlaying) return;
                  if (player?.getPlayerState() !== api.PlayerState.PAUSED)
                    return;
                  wantPlaying = false;
                  cancelRetry();
                  setStatus("paused");
                }, PAUSE_SETTLE_MS);
                break;
              case api.PlayerState.ENDED:
                fail();
                break;
            }
          },
          onError: fail,
        },
      });
    }

    function start() {
      loadYouTubeAPI().then(
        (YT) => !disposed && create(YT),
        () => {
          if (disposed) return;
          setStatus("unavailable");
          schedule(start);
        },
      );
    }

    function play() {
      if (!player) return;
      wantPlaying = true;
      lastProgress = performance.now();
      if (broken) playNextStation();
      else player.playVideo();
      setStatus("playing");
    }

    function pause() {
      wantPlaying = false;
      cancelRetry();
      clearTimeout(pauseCheck);
      player?.pauseVideo();
      setStatus("paused");
    }

    // Live playback can freeze without any event saying so; watch the clock.
    const watchdog = window.setInterval(() => {
      if (!wantPlaying || !player || retry !== undefined) return;
      const time = player.getCurrentTime?.() ?? 0;
      const now = performance.now();
      if (time !== lastTime) {
        lastTime = time;
        lastProgress = now;
      } else if (now - lastProgress > STALL_MS) {
        fail();
      }
    }, WATCHDOG_MS);

    start();

    return () => {
      disposed = true;
      cancelRetry();
      clearTimeout(pauseCheck);
      clearInterval(watchdog);
      controls.current = null;
      player?.destroy();
      host.replaceChildren();
    };
  }, [stations]);

  return {
    hostRef,
    status,
    play: () => controls.current?.play(),
    pause: () => controls.current?.pause(),
  };
}
