import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { config } from "./config/network";
import App from "./App";
import "./style.css";
const AdminPage = lazy(() => import("./admin/AdminPage"));
const isAdminPage = /^\/admin(?:\/|$)/.test(window.location.pathname);
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <WagmiProvider config={config}>
      <QueryClientProvider client={client}>
        {isAdminPage ? <Suspense fallback={<p style={{padding:32}}>관리자 화면을 불러오고 있습니다.</p>}><AdminPage /></Suspense> : <App />}
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>,
);
