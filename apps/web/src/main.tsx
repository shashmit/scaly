import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, useNavigate } from "react-router-dom";
import { ClerkProvider } from "@clerk/clerk-react";
import { Root, preloadRoute } from "./Root";
import { installGlobalErrorReporting } from "./lib/errorReporting";
import "./fonts.css";
import "./styles.css";
import "./workspace.css";

const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!CLERK_PUBLISHABLE_KEY) {
  console.error("Missing VITE_CLERK_PUBLISHABLE_KEY");
}

installGlobalErrorReporting();

// Routes Clerk's own navigation (e.g. closing the sign-in modal) through the
// app's router instead of a full page reload.
function ClerkProviderWithRouter({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} routerPush={(to) => navigate(to)} routerReplace={(to) => navigate(to, { replace: true })}>
      {children}
    </ClerkProvider>
  );
}

// The Convex client, the toast layer and every workspace screen live in the
// lazily loaded Workspace module; this entry carries only what a visitor needs.
const container = document.getElementById("root")!;
void preloadRoute(window.location.pathname)
  .catch(() => { /* A failed preload falls back to the lazy route. */ })
  .then(() => {
    ReactDOM.createRoot(container).render(
      <React.StrictMode>
        <BrowserRouter>
          <ClerkProviderWithRouter>
            <Root />
          </ClerkProviderWithRouter>
        </BrowserRouter>
      </React.StrictMode>
    );
  });
