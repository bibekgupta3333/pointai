import React from "react";
import { createRoot } from "react-dom/client";
import { PanelApp } from "./panel/PanelApp";
import "./panel/styles.css";

// CSP violation reporting — log to console so we can detect blocked resources
if (typeof document !== "undefined") {
  document.addEventListener("securitypolicyviolation", (e) => {
    console.warn(
      `[CSP] Blocked: ${e.violatedDirective} — ${e.blockedURI}`,
    );
  });
}

const root = document.getElementById("root");

if (!root) {
  throw new Error("Pointer panel root element was not found");
}

createRoot(root).render(
  <React.StrictMode>
    <PanelApp />
  </React.StrictMode>,
);
