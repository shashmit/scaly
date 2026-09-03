import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, useNavigate } from "react-router-dom";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ClerkProvider, useAuth } from "@clerk/clerk-react";
import { App } from "./App";
import { FeedbackProvider } from "./components/Feedback";
import "./styles.css";
import "./templates/invoice-templates.css";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);
const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!CLERK_PUBLISHABLE_KEY) {
  console.error("Missing VITE_CLERK_PUBLISHABLE_KEY");
}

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

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ClerkProviderWithRouter>
        <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
          <FeedbackProvider>
            <App />
          </FeedbackProvider>
        </ConvexProviderWithClerk>
      </ClerkProviderWithRouter>
    </BrowserRouter>
  </React.StrictMode>
);
