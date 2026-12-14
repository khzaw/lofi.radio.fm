# lofi radio fm

A record player that plays a 24/7 lofi stream from YouTube, live at [lofi.ericaknight.me](https://lofi.ericaknight.me).

Built with Vite, React and TypeScript, using Bun. `bun run build` outputs a static site to `dist/`; the `Dockerfile` serves it with unprivileged nginx on port 8080, and CI publishes that image to `ghcr.io/khzaw/lofi-radio-fm` on every push to `main`.

```sh
bun install
bun run dev      # local dev server
bun run build    # type-check and build to dist/
bun run preview  # serve the production build locally
```

Drag the tonearm onto the record to play, or lift it off to stop. The start/stop key, Space and K also play and pause.
