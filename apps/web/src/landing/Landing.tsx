import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SignIn, SignUp } from "@clerk/clerk-react";
import "./landing.css";
import "./home.css";
import { usePageMeta } from "../lib/pageMeta";
import { LANDING_FAQ } from "./faq";
import { FooterLinks } from "./PublicFooter";
import { DEMO_DRAFT, type DemoDraft } from "./demo";
import { TryInvoice } from "./TryInvoice";
import { Hill, Route } from "./Route";

export const LANDING_META = {
  title: "Scaly — Invoicing and Payment Tracking for Small Teams",
  description:
    "Create invoices by hand or with AI, export PDFs, schedule recurring drafts, and track balances, part payments, and withholding in Scaly.",
  path: "/",
};

/**
 * Signed-out landing. The headline sits in the sky of the poster; signing in
 * swaps it for the ticket in place. Below, one invoice the visitor can edit
 * carries through the page: written, then followed until it is paid.
 */
export function Landing() {
  usePageMeta(LANDING_META);
  const [draft, setDraft] = useState<DemoDraft>(DEMO_DRAFT);
  const ticketRef = useRef<HTMLDivElement>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const openAuth = (mode: "sign-in" | "sign-up") => {
    setAuthMode(mode);
    setSigningIn(true);
  };
  // The form opens in the hero, so buttons further down bring the reader up to it.
  useEffect(() => {
    if (!signingIn) return;
    ticketRef.current?.focus({ preventScroll: true });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
  }, [signingIn]);
  const closeAuth = () => {
    setSigningIn(false);
    setAuthMode("sign-in");
  };
  const switchAuthMode = () => {
    setAuthMode((mode) => (mode === "sign-in" ? "sign-up" : "sign-in"));
  };

  // On phones the nav links fold into a menu behind a hamburger button. The
  // menu closes on Escape, on a tap outside the header, or after picking a link.
  const navRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [navFloating, setNavFloating] = useState(false);
  useEffect(() => {
    const updateNav = () => setNavFloating(window.scrollY > 48);
    updateNav();
    window.addEventListener("scroll", updateNav, { passive: true });
    return () => window.removeEventListener("scroll", updateNav);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [menuOpen]);

  return (
    <div className="lp lp--print" id="top">
        <header className={`lp-nav lp-nav--landing lp-nav--menu${navFloating ? " lp-nav--floating" : ""}${menuOpen ? " lp-nav--open" : ""}`} ref={navRef}>
          <a className="lp-wordmark" href="#top">
            <TramMark />
            <span>Scaly</span>
          </a>
          <button
            type="button"
            className="lp-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="lp-menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
              {menuOpen ? (
                <path d="M5 5l12 12M17 5L5 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              ) : (
                <path d="M3 6h16M3 11h16M3 16h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              )}
            </svg>
          </button>
          <nav className="lp-navlinks" id="lp-menu" onClick={() => setMenuOpen(false)}>
            <a className="lp-navlink" href="#how">
              How it works
            </a>
            <a className="lp-navlink" href="#inside">
              What’s inside
            </a>
            <Link className="lp-navlink" to="/document">
              Docs
            </Link>
            <button type="button" className="lp-navlink lh-nav-signin" onClick={() => openAuth("sign-in")}>
              Sign in
            </button>
          </nav>
        </header>

      <section className={`lp-hero lh-hero${signingIn ? " lh-hero--auth" : ""}`}>
        {/* AVIF first, WebP next, the original JPEG last; a phone gets the
            960px file. `display: contents` keeps the image a direct layout
            child of the hero, as the stylesheet expects. */}
        <picture style={{ display: "contents" }}>
          <source type="image/avif" srcSet="/hero-landscape-960.avif 960w, /hero-landscape.avif 1672w" sizes="100vw" />
          <source type="image/webp" srcSet="/hero-landscape-960.webp 960w, /hero-landscape.webp 1672w" sizes="100vw" />
          <img
            className="lp-scene lp-hero-image"
            src="/hero-landscape.jpg"
            alt=""
            width={1672}
            height={941}
            loading="eager"
            // React 18 only knows the lowercase attribute name.
            {...{ fetchpriority: "high" }}
            decoding="async"
            aria-hidden="true"
          />
        </picture>
        {signingIn ? (
        <div className="lp-stage">
          <div className="lp-ticket lp-ticket--open" ref={ticketRef} tabIndex={-1}>
            <h1 className="sr-only">{authMode === "sign-in" ? "Sign in" : "Create an account"}</h1>
              <div className="lp-ticket-form">
                {authMode === "sign-in" ? (
                  <SignIn
                    key="sign-in"
                    routing="virtual"
                    forceRedirectUrl="/dashboard"
                    signUpForceRedirectUrl="/dashboard"
                    appearance={CLERK_APPEARANCE}
                  />
                ) : (
                  <SignUp
                    key="sign-up"
                    routing="virtual"
                    forceRedirectUrl="/dashboard"
                    signInForceRedirectUrl="/dashboard"
                    appearance={CLERK_APPEARANCE}
                  />
                )}
                <div className="lp-auth-switch" aria-live="polite">
                  <span>{authMode === "sign-in" ? "Don’t have an account?" : "Already have an account?"}</span>
                  <button type="button" onClick={switchAuthMode}>
                    {authMode === "sign-in" ? "Sign up" : "Sign in"}
                  </button>
                </div>
                <button type="button" className="lp-back" onClick={closeAuth}>
                  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M16 10H5M9 5l-5 5 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Back
                </button>
              </div>
          </div>
        </div>
        ) : (
          <div className="lh-wrap lh-sky">
            <h1>Write the invoice. <span>See what’s owed.</span></h1>
            <div className="lh-sky-side">
              <p>Scaly is invoicing for freelancers and small teams. Write an invoice yourself or describe it to the assistant, share the PDF, and record payments as they arrive.</p>
              <div className="lh-actions">
                <button type="button" className="lh-button lh-button--cream" onClick={() => openAuth("sign-up")}>Create an account</button>
                <a className="lh-button lh-button--line" href="#try">Try it first</a>
              </div>
            </div>
          </div>
        )}
        <Hill />
      </section>

      <TryInvoice draft={draft} onChange={setDraft} onStart={() => openAuth("sign-up")} />
      <Route draft={draft} />

      <section className="lh-inside" id="inside" aria-labelledby="lh-inside-title">
        <Hill flip />
        <div className="lh-wrap">
          <h2 className="lh-h2" id="lh-inside-title">Everything around the invoice</h2>
          <ul className="lh-features">
            {FEATURES.map((feature) => (
              <li key={feature.title}>
                <img src={feature.illustration} alt="" width="768" height="512" loading="lazy" decoding="async" />
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="lp-faq lh-faq" id="faq" aria-labelledby="lp-faq-title">
        <Hill />
        <div className="lp-faq-inner">
          <h2 className="lh-h2" id="lp-faq-title">Common questions</h2>
          <div className="lp-faq-list">
            {LANDING_FAQ.map((item) => (
              <details key={item.q} className="lp-faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
                {item.guide && <p><a href={item.guide.href}>{item.guide.label}</a></p>}
              </details>
            ))}
          </div>
        </div>
      </section>

      <footer className="lp-foot lp-foot--cta">
        <picture style={{ display: "contents" }}>
          <source type="image/avif" srcSet="/illustrations/footer-landscape.avif" />
          <img className="lp-foot-art" src="/illustrations/footer-landscape.webp" alt="" width={2172} height={724} loading="lazy" decoding="async" />
        </picture>
      <section className="lp-cta" aria-label="Get started with Scaly">
        <div className="lp-cta-inner">
          <h2 className="lh-h2">Create your first invoice</h2>
          <button type="button" className="lh-button lh-button--cream" onClick={() => openAuth("sign-up")}>Create an account</button>
        </div>
      </section>

        <div className="lp-foot-inner">
          <span className="lp-wordmark lp-wordmark--foot">
            <TramMark />
            <span>Scaly</span>
          </span>
          <FooterLinks />
          <span className="lp-foot-note">Invoicing for freelancers and small teams · © 2026</span>
        </div>
      </footer>
    </div>
  );
}

// Clerk's sign-in form, dressed as part of the ticket. Colors are the poster
// palette from landing.css; the class hooks are styled there under `.lp-ck-*`.
const CLERK_APPEARANCE = {
  variables: {
    colorPrimary: "#12173f",
    colorPrimaryForeground: "#f6e4be",
    colorBackground: "transparent",
    colorForeground: "#12173f",
    colorMutedForeground: "rgba(18, 23, 63, 0.62)",
    colorMuted: "rgba(18, 23, 63, 0.06)",
    colorInput: "#fcf3df",
    colorInputForeground: "#12173f",
    colorBorder: "rgba(18, 23, 63, 0.22)",
    colorNeutral: "#12173f",
    colorRing: "#d4581c",
    colorDanger: "#b3261e",
    colorSuccess: "#1b5233",
    colorWarning: "#d4581c",
    colorShadow: "transparent",
    fontFamily: '"Inter", ui-sans-serif, system-ui, sans-serif',
    fontFamilyButtons: '"Inter", ui-sans-serif, system-ui, sans-serif',
    fontSize: "0.9rem",
    borderRadius: "14px",
  },
  layout: {
    socialButtonsPlacement: "bottom" as const,
    socialButtonsVariant: "blockButton" as const,
    unsafe_disableDevelopmentModeWarnings: true,
  },
  elements: {
    rootBox: "lp-ck-root",
    cardBox: "lp-ck-box",
    card: "lp-ck-card",
    header: "lp-ck-header",
    headerTitle: "lp-ck-title",
    headerSubtitle: "lp-ck-subtitle",
    main: "lp-ck-main",
    form: "lp-ck-form",
    formFieldRow: "lp-ck-field-row",
    logoBox: "lp-ck-hide",
    formFieldLabel: "lp-ck-label",
    formFieldInput: "lp-ck-input",
    otpCodeFieldInputs: "lp-ck-otp-inputs",
    otpCodeFieldInputContainer: "lp-ck-otp-container",
    otpCodeFieldInput: "lp-ck-otp-input",
    formButtonPrimary: "lp-ck-primary",
    socialButtonsBlockButton: "lp-ck-social",
    dividerLine: "lp-ck-divider-line",
    dividerText: "lp-ck-divider-text",
    footer: "lp-ck-footer",
    footerAction: "lp-ck-footer-action",
    footerActionText: "lp-ck-footer-text",
    footerActionLink: "lp-ck-footer-link",
    identityPreview: "lp-ck-identity",
    identityPreviewEditButton: "lp-ck-footer-link",
    formResendCodeLink: "lp-ck-footer-link",
    alternativeMethodsBlockButton: "lp-ck-social",
    backLink: "lp-ck-footer-link",
  },
};

function TramMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M14 3v3M11 6h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="5" y="7" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 15h18" stroke="currentColor" strokeWidth="1.8" />
      <rect x="8" y="10" width="3.5" height="3" fill="currentColor" />
      <rect x="12.25" y="10" width="3.5" height="3" fill="currentColor" />
      <rect x="16.5" y="10" width="3.5" height="3" fill="currentColor" />
      <circle cx="10" cy="23" r="1.8" fill="currentColor" />
      <circle cx="18" cy="23" r="1.8" fill="currentColor" />
    </svg>
  );
}

// The first three get the wide columns: they are what a spreadsheet can't do.
const FEATURES = [
  {
    title: "AI assistant",
    body: "Ask Scaly to draft an invoice or a recurring schedule for review. Attach a PDF or image to extract details, or ask what’s overdue.",
    illustration: "/illustrations/ai-assistant.webp",
  },
  {
    title: "Payments and history",
    body: "Log full or partial payments on issued invoices. Cash received and tax deducted at source are recorded separately, so the balance reflects both.",
    illustration: "/illustrations/history.webp",
  },
  {
    title: "Business connections",
    body: "Connect with another business using a code. Your invoices arrive in their Scaly, where they can report a payment for you to confirm.",
    illustration: "/illustrations/business-connections.webp",
  },
  {
    title: "Invoices",
    body: "Line items, payment terms, a discount, and tax as a percentage or amount. Download the PDF in one of seven templates.",
    illustration: "/illustrations/invoices.webp",
  },
  {
    title: "Recurring",
    body: "Weekly to yearly schedules. Scaly prepares each draft for you to review and issue.",
    illustration: "/illustrations/recurring.webp",
  },
  {
    title: "Customers",
    body: "Billing currency, addresses, and tax details, saved once. Invoice as any of your businesses.",
    illustration: "/illustrations/customers.webp",
  },
  {
    title: "Dashboard and analytics",
    body: "Overdue balances, cash received this month, and a 12-month view of money in and out.",
    illustration: "/illustrations/dashboard.webp",
  },
];
