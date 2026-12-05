import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installFormGuard } from "./form-guard";
import "./style.css";
import "./workspace.css";
installFormGuard();
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
