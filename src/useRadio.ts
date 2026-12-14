import { useEffect, useRef, useState } from "react";
import { loadYouTubeAPI } from "./youtube";

export type RadioStatus =
  | "loading" // the player isn't ready yet
  | "paused"
  | "playing"
  | "reconnecting" // meant to be playing, getting the stream back
  | "unavailable"; // couldn't load the stream; playing tries again

// How often to check that playback is moving, and how long it may sit still.
const WATCHDOG_MS = 5_000;
// YouTube reports brief pauses while a live stream starts up; only believe one that lasts.
const PAUSE_SETTLE_MS = 1_500;
const STALL_MS = 20_000;
const MAX_BACKOFF_MS = 60_000;

/**
 * Plays a YouTube live stream through a hidden player, and keeps it playing:
 * if the stream ends, errors or stalls while it should be playing, it is
 * reloaded with backoff until it comes back. A pause from outside (media keys,
 * headphones) is respected.
 */
export function useRadio(videoId: string) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controls = useRef<{ play(): void; pause(): void } | null>(null);
  const [status, setStatus] = useState<RadioStatus>("loading");

  useEffect(() => {
    const host = hostRef.current!;
    let disposed = false;
    let player: YT.Player | undefined;
    let wantPlaying = false;
    let broken = false; // the current load failed; playVideo() won't help
    let failures = 0;
    let retry: number | undefined;
    let pauseCheck: number | undefined;
    let lastTime = -1;
    let lastProgress = 0;

    const backoff = () => Math.min(1000 * 2 ** failures++, MAX_BACKOFF_MS);

    function schedule(fn: () => void, delay: number) {
      clearTimeout(retry);
      retry = window.setTimeout(() => {
        retry = undefined;
        if (!disposed) fn();
      }, delay);
    }

    function reload() {
      setStatus("reconnecting");
      schedule(() => {
        if (!wantPlaying || !player) return;
        lastProgress = performance.now();
        player.loadVideoById(videoId);
      }, backoff());
    }

    function create(api: typeof YT) {
      // YT.Player swaps its target for an iframe, so hand it a node React doesn't own.
      const target = document.createElement("div");
      host.append(target);
      player = new api.Player(target, {
        width: 0,
        height: 0,
        videoId,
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
                  clearTimeout(retry);
                  setStatus("paused");
                }, PAUSE_SETTLE_MS);
                break;
              case api.PlayerState.ENDED:
                if (wantPlaying) reload();
                else setStatus("paused");
                break;
            }
          },
          onError: () => {
            broken = true;
            if (wantPlaying) reload();
            else setStatus("unavailable");
          },
        },
      });
    }

    function start() {
      loadYouTubeAPI().then(
        (YT) => !disposed && create(YT),
        () => {
          setStatus("unavailable");
          schedule(start, backoff());
        },
      );
    }

    function play() {
      if (!player) return;
      wantPlaying = true;
      lastProgress = performance.now();
      if (broken) player.loadVideoById(videoId);
      else player.playVideo();
      setStatus("playing");
    }

    function pause() {
      wantPlaying = false;
      clearTimeout(retry);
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
        broken = true;
        reload();
      }
    }, WATCHDOG_MS);

    start();

    return () => {
      disposed = true;
      clearTimeout(retry);
      clearTimeout(pauseCheck);
      clearInterval(watchdog);
      controls.current = null;
      player?.destroy();
      host.replaceChildren();
    };
  }, [videoId]);

  return {
    hostRef,
    status,
    play: () => controls.current?.play(),
    pause: () => controls.current?.pause(),
  };
}
