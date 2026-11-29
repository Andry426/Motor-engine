import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { I18nProvider } from "./lib/i18n";
import { ToastProvider } from "./components/ui";
import { LiveProvider } from "./lib/live";
import "./styles.css";
import "./extra.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <I18nProvider>
      <ToastProvider>
        <LiveProvider>
          <App />
        </LiveProvider>
      </ToastProvider>
    </I18nProvider>
  </React.StrictMode>,
);
