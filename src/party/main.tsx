import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { PartyApp } from "./PartyApp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PartyApp />
  </StrictMode>,
);
