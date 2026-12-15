# lofi radio fm

A record player that plays 24/7 lofi radio, live at [lofi.ericaknight.me](https://lofi.ericaknight.me).

Built with Vite, React and TypeScript, using Bun. `bun run build` outputs a static site to `dist/`; the `Dockerfile` serves it with unprivileged nginx on port 8080, and CI publishes that image to `ghcr.io/khzaw/lofi-radio-fm` on every push to `main`.

```sh
bun install
bun run dev      # local dev server
bun run build    # type-check and build to dist/
bun run preview  # serve the production build locally
```

Drag the tonearm onto the record to play, or lift it off to stop. The start/stop key, Space and K also play and pause.

The theme follows the system. The button in the corner switches it, and switching back follows the system again. The record is always the opposite of the deck: black on the light one, white on the dark one. Colours for both live in `src/theme.css`.

The stations are listed in `src/stations.ts`, best first. If one ends, errors or freezes, the next takes over. Internet radio goes first because YouTube stops its streams for some listeners; YouTube is only loaded if every radio station fails.
