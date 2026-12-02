import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { SignedIn, SignedOut, useAuth } from "@clerk/clerk-react";
import { Landing } from "./landing/Landing";
import { NotFound } from "./NotFound";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { dashboardRoutePaths, legacyDashboardPath } from "./lib/dashboardNavigation";
import { isIndexablePath, isPublicContentPath, isWorkspacePath, likelySignedIn, MCP_DOCUMENT_PATH } from "./lib/routeShell";

// The signed-in workspace and the manual are separate downloads. A visitor to
// the landing page gets the landing page; the app arrives when it is needed.
const Workspace = lazy(() => import("./Workspace"));
const LazyDocument = lazy(() => import("./Document").then((module) => ({ default: module.Document })));
const LazyMcpDocument = lazy(() => import("./docs/McpDocument").then((module) => ({ default: module.McpDocument })));
const LazyBlogIndex = lazy(() => import("./blog/Blog").then((module) => ({ default: module.BlogIndex })));
const LazyBlogPost = lazy(() => import("./blog/Blog").then((module) => ({ default: module.BlogPostRoute })));
const DeletedAccountScreen = lazy(() => import("./components/DeletedAccountScreen").then((module) => ({ default: module.DeletedAccountScreen })));

/**
 * The manual is prerendered into the HTML. main.tsx loads its code before the
 * first render when the visit starts there, so React swaps like for like
 * instead of blanking the page while a lazy chunk downloads.
 */
let preloadedDocument: ComponentType | null = null;
let preloadedMcpDocument: ComponentType | null = null;
let preloadedBlog: { BlogIndex: ComponentType; BlogPostRoute: ComponentType } | null = null;

export async function preloadRoute(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/document") preloadedDocument = (await import("./Document")).Document;
  else if (path === MCP_DOCUMENT_PATH) preloadedMcpDocument = (await import("./docs/McpDocument")).McpDocument;
  // The blog is prerendered too, so it gets the same like-for-like swap.
  else if (isPublicContentPath(path)) preloadedBlog = await import("./blog/Blog");
  // Start the workspace download early; no need to wait for it.
  else if (isWorkspacePath(path)) void import("./Workspace").catch(() => { /* The lazy route retries and reports. */ });
}

function RouteFallback() {
  return <div className="route-loading" role="status" aria-label="Loading" />;
}

/**
 * "/" shows the landing page straight away instead of waiting for the auth
 * library to load, which used to blank the prerendered page for a moment.
 * A returning signed-in user is the exception: the session hint says to wait,
 * and they are redirected without the landing page flashing past.
 */
function Home() {
  const { isLoaded, userId } = useAuth();
  if (isLoaded) return userId ? <Navigate to="/dashboard" replace /> : <Landing />;
  return likelySignedIn(document.cookie) ? <RouteFallback /> : <Landing />;
}

function LegacyDashboardRedirect() {
  const { pathname, search, hash, state } = useLocation();
  return <Navigate to={{ pathname: legacyDashboardPath(pathname), search, hash }} state={state} replace />;
}

export function Root() {
  const { pathname } = useLocation();
  useEffect(() => {
    const robots = document.querySelector('meta[name="robots"]');
    const path = pathname.replace(/\/+$/, "") || "/";
    robots?.setAttribute("content", isIndexablePath(path)
      ? "index, follow, max-image-preview:large"
      : "noindex, nofollow");
  }, [pathname]);
  const { userId } = useAuth();
  const [deletedAccountId, setDeletedAccountId] = useState<string | null>(null);
  const [identityDeletedFor, setIdentityDeletedFor] = useState<string | null>(null);
  useEffect(() => {
    const deleted = (event: Event) => {
      setDeletedAccountId(userId ?? null);
      if ((event as CustomEvent).detail?.identityDeleted) setIdentityDeletedFor(userId ?? null);
    };
    window.addEventListener("scaly:account-deleted", deleted);
    return () => window.removeEventListener("scaly:account-deleted", deleted);
  }, [userId]);
  useEffect(() => {
    const storedTheme = localStorage.getItem("scalyTheme");
    if (storedTheme === "dark" || storedTheme === "light") {
      document.documentElement.setAttribute("data-theme", storedTheme);
    }
  }, []);

  if (userId && deletedAccountId === userId) {
    return <Suspense fallback={<RouteFallback />}><DeletedAccountScreen identityDeleted={identityDeletedFor === userId} /></Suspense>;
  }
  const DocumentPage = preloadedDocument ?? LazyDocument;
  const McpDocumentPage = preloadedMcpDocument ?? LazyMcpDocument;
  const BlogIndexPage = preloadedBlog?.BlogIndex ?? LazyBlogIndex;
  const BlogPostPage = preloadedBlog?.BlogPostRoute ?? LazyBlogPost;
  return (
    <ErrorBoundary fullPage resetKey={pathname}>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route
            element={
              <>
                <SignedIn>
                  <Workspace />
                </SignedIn>
                <SignedOut>
                  <Navigate to="/" replace />
                </SignedOut>
              </>
            }
          >
            {/* The shared workspace renders the selected page from the URL. */}
            {dashboardRoutePaths.map(path => <Route key={path} path={path} caseSensitive element={<></>} />)}
          </Route>
          <Route path="/dashboard/*" element={<LegacyDashboardRedirect />} />
          <Route path="/settings" element={<LegacyDashboardRedirect />} />
          {/* Public on purpose: the manual is useful before you have an account,
              and it's the page you send someone when sharing a connect code. */}
          <Route path="/document" element={<DocumentPage />} />
          <Route path={MCP_DOCUMENT_PATH} element={<McpDocumentPage />} />
          <Route path="/blog" element={<BlogIndexPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
          {/* The host answers unknown URLs with a static 404 page; this is the
              same message for a bad link followed inside the app. */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
