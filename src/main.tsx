import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css"; // first: theme.ts reads its colours
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
