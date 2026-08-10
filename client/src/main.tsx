// Copyright (c) 2026 Luca Neotti
// Licensed under the Elastic License v2.0 — see LICENSE for details.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Router from "./components/Router";
import { AuthProvider } from "./contexts/AuthContext";
import { NotificationProvider } from "./contexts/NotificationContext";
import { loadRuntimeConfig } from "./config/runtime";

// La configurazione specifica dell'ambiente è caricata PRIMA di montare React
// (vedi config/runtime.ts): così i componenti possono leggerla in modo
// sincrono con getConfig(), senza stati di caricamento intermedi.
// Non top-level await: richiederebbe un build target ES2022+, mentre così il
// bundle resta compatibile con il target di default di Vite.
// TanStack Query gestisce tutte le letture dal server: cache, deduplica delle
// richieste, cancellazione di quelle obsolete. `retry: false` perché gli errori
// che vediamo sono 401/403/404 — riprovarli non serve, e il retry automatico
// ritarderebbe solo la comparsa del messaggio all'utente.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

loadRuntimeConfig().then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <NotificationProvider>
            <RouterProvider router={Router} />
          </NotificationProvider>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>
  );
});
