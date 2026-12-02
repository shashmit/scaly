import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useAuth } from "@clerk/clerk-react";
import { FeedbackProvider } from "./components/Feedback";
import { Dashboard } from "./App";

/**
 * Everything a signed-in session needs and a visitor does not: the workspace
 * screens, the Convex client and the toast/dialog layer. Root.tsx loads this
 * module on demand, so the landing page and the manual do not download it.
 */
const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

export default function Workspace() {
  const { userId } = useAuth();
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <FeedbackProvider>
        {/* Keyed by account so nothing held in state survives a switch. */}
        <Dashboard key={userId} />
      </FeedbackProvider>
    </ConvexProviderWithClerk>
  );
}
