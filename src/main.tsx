import React from "react";
import { createRoot } from "react-dom/client";
import { PanelApp } from "./panel/PanelApp";
import "./panel/styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Pointer panel root element was not found");
}

createRoot(root).render(
  <React.StrictMode>
    <PanelApp />
  </React.StrictMode>,
);
