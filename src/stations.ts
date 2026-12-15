export type Station = { audio: string } | { youtube: string };

/**
 * 24/7 lofi, in the order to try it. Every station has a different owner, so
 * one going off air leaves the rest.
 */
export const STATIONS: readonly Station[] = [
  // Internet radio: plain audio, with no scripts for an ad blocker to stop.
  { audio: "https://live.hunter.fm/lofi_normal" }, // Hunter.FM Lo-Fi
  { audio: "https://radio.nia.nc/radio/8020/lofi-hq-stream.aac" }, // NIA Radio Lo-Fi
  { audio: "https://stream.laut.fm/lofi" }, // laut.fm lofi
  { audio: "https://listen.reyfm.de/lofi_320kbps.mp3" }, // REYFM #lofi
  // YouTube live streams, as a last resort: YouTube stops them for some listeners.
  { youtube: "7NOSDKb0HlU" }, // Chillhop Music: lofi hip hop radio
  { youtube: "rFZHOHl-L8A" }, // Lofi Girl: lofi hip hop radio
];
