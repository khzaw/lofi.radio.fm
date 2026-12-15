import { useEffect, useRef, useState } from "react";
import type { Station } from "./stations";
import { loadYouTubeAPI } from "./youtube";

export type RadioStatus = "paused" | "playing" | "tuning"; // meant to be playing, but no sound yet

// How often to check that playback is moving.
const WATCHDOG_MS = 5_000;
// How long a station may take to start. Every failure in a row buys the next one
// more time, so a slow connection gets there in the end.
const START_MS = 10_000;
const MAX_START_MS = 120_000;
// How long a station that was playing may sit still.
const STALL_MS = 10_000;
// YouTube reports brief pauses while a live stream starts up; only believe one that lasts.
const PAUSE_SETTLE_MS = 1_500;
const MAX_BACKOFF_MS = 60_000;

/**
 * Plays live stations and keeps the music going: if one ends, errors or stalls
 * while it should be playing, the next takes over, round and round until one
 * works. A pause from outside (media keys, headphones) is respected.
 *
 * `stations` go best first. Pass the same array on every render. YouTube is only
 * loaded, into `hostRef`, if a YouTube station gets its turn.
 */
export function useRadio(stations: readonly Station[]) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controls = useRef<{ play(): void; pause(): void } | null>(null);
  const [status, setStatus] = useState<RadioStatus>("paused");

  useEffect(() => {
    const host = hostRef.current!;
    // One element for every radio station: Safari only lets audio start by itself
    // on an element the listener has already started.
    const audio = new Audio();
    let player: YT.Player | undefined; // set once it's ready
    let loadingPlayer = false;

    let disposed = false;
    let wantPlaying = false;
    let station = 0;
    let started = false; // the current station has played
    let failures = 0; // in a row, since something last played
    let retry: number | undefined;
    let pauseCheck: number | undefined;
    let lastTime = 0;
    let lastProgress = 0;

    const videoId = () => {
      const current = stations[station];
      return "youtube" in current ? current.youtube : undefined;
    };

    function cancelTimers() {
      clearTimeout(retry);
      clearTimeout(pauseCheck);
      retry = undefined;
    }

    /** Starts the current station from its live edge. */
    function tune() {
      cancelTimers();
      started = false;
      lastTime = 0;
      lastProgress = performance.now();
      const current = stations[station];
      if ("audio" in current) {
        player?.stopVideo();
        audio.src = current.audio;
        audio.play().catch((error: DOMException) => {
          // The browser wants a click first. Other failures arrive as error events.
          if (error.name === "NotAllowedError") onPaused();
        });
      } else {
        audio.pause();
        if (player) player.loadVideoById(current.youtube);
        else loadPlayer();
      }
    }

    /** The current station is no good: move to the next, slowing down after each full round. */
    function fail(reason: string) {
      if (disposed || !wantPlaying || retry !== undefined) return;
      console.warn("Station failed:", reason, stations[station]);
      setStatus("tuning");
      station = (station + 1) % stations.length;
      const rounds = Math.floor(failures++ / stations.length);
      retry = window.setTimeout(
        tune,
        Math.min(1000 * 2 ** rounds, MAX_BACKOFF_MS),
      );
    }

    function onPlaying() {
      cancelTimers();
      wantPlaying = true;
      started = true;
      failures = 0;
      lastProgress = performance.now();
      setStatus("playing");
    }

    function onPaused() {
      wantPlaying = false;
      cancelTimers();
      setStatus("paused");
    }

    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("ended", () => fail("the stream ended"));
    audio.addEventListener("error", () =>
      fail(audio.error?.message || "couldn't load"),
    );
    audio.addEventListener("pause", () => {
      // Also fires when a stream ends, and when we move on to YouTube.
      if (wantPlaying && !audio.ended && !videoId()) onPaused();
    });

    function loadPlayer() {
      if (loadingPlayer) return;
      loadingPlayer = true;
      loadYouTubeAPI().then(
        (api) => !disposed && createPlayer(api),
        () => {
          loadingPlayer = false;
          if (videoId()) fail("couldn't load YouTube");
        },
      );
    }

    function createPlayer(api: typeof YT) {
      // YT.Player swaps its target for an iframe, so hand it a node React doesn't own.
      const target = document.createElement("div");
      host.append(target);
      const created = new api.Player(target, {
        // The regular player's tracking gets caught by ad blockers and Brave Shields.
        host: "https://www.youtube-nocookie.com",
        width: 0,
        height: 0,
        playerVars: { playsinline: 1 },
        events: {
          onReady: () => {
            player = created;
            const id = videoId();
            if (id && wantPlaying) player.loadVideoById(id);
          },
          onStateChange: ({ data }) => {
            if (!videoId()) return; // moved on to another station
            switch (data) {
              case api.PlayerState.PLAYING:
                onPlaying();
                break;
              case api.PlayerState.PAUSED:
                clearTimeout(pauseCheck);
                pauseCheck = window.setTimeout(() => {
                  if (created.getPlayerState() === api.PlayerState.PAUSED)
                    onPaused();
                }, PAUSE_SETTLE_MS);
                break;
              case api.PlayerState.ENDED:
                fail("the stream ended");
                break;
            }
          },
          onError: ({ data }) => {
            if (videoId()) fail(`YouTube error ${data}`);
          },
        },
      });
    }

    function play() {
      wantPlaying = true;
      setStatus("playing");
      tune();
    }

    function pause() {
      onPaused();
      audio.pause();
      player?.pauseVideo();
    }

    // Live playback can freeze without any event saying so; watch the clock.
    const watchdog = window.setInterval(() => {
      if (!wantPlaying || retry !== undefined) return;
      const time = videoId()
        ? (player?.getCurrentTime?.() ?? 0)
        : audio.currentTime;
      const now = performance.now();
      if (time !== lastTime) {
        lastTime = time;
        lastProgress = now;
        if (started) setStatus("playing");
        return;
      }
      const still = now - lastProgress;
      const patience = started
        ? STALL_MS
        : Math.min(START_MS * (failures + 1), MAX_START_MS);
      if (still > patience) fail(started ? "froze" : "took too long to start");
      else if (still > WATCHDOG_MS / 2) setStatus("tuning");
    }, WATCHDOG_MS);

    controls.current = { play, pause };

    return () => {
      disposed = true;
      wantPlaying = false;
      controls.current = null;
      cancelTimers();
      clearInterval(watchdog);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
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
