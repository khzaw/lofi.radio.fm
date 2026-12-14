declare global {
  interface Window {
    YT?: typeof YT;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let api: Promise<typeof YT> | undefined;

/** Loads the YouTube IFrame Player API once and resolves with the global `YT`. */
export function loadYouTubeAPI(): Promise<typeof YT> {
  api ??= new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT!);
    };

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      api = undefined;
      script.remove();
      reject(new Error("Failed to load the YouTube IFrame API"));
    };
    document.head.append(script);
  });
  return api;
}
