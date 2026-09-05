import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SignIn, SignUp } from "@clerk/clerk-react";
import { Scene } from "./Scene";
import "./landing.css";
import { usePageMeta } from "../lib/pageMeta";

const LANDING_META = {
  title: "Scaly — AI Invoicing for Freelancers & Small Teams",
  description:
    "Draft invoices from a sentence, send them, and watch them get paid. Scaly keeps clients, recurring billing, reminders, and payments in one place.",
  path: "/",
};

// Each floating card drifts at its own speed as the hero scrolls out of
// view, so the ticket reads as the one fixed point everything else moves
// around. Skipped entirely under prefers-reduced-motion.
const PARALLAX_SPEED = [-0.12, -0.2, -0.16, -0.24];

function useHeroParallax(heroRef: React.RefObject<HTMLElement>, cardRefs: React.RefObject<HTMLDivElement>[]) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const hero = heroRef.current;
        if (!hero) return;
        const progress = Math.min(1, Math.max(0, window.scrollY / hero.offsetHeight));
        cardRefs.forEach((ref, i) => {
          if (ref.current) {
            ref.current.style.setProperty("--py", `${progress * 90 * PARALLAX_SPEED[i]}px`);
          }
        });
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [heroRef, cardRefs]);
}

/**
 * Signed-out landing. The sign-in ticket sits in the middle of an illustrated
 * landscape; four floating cards around it each show one real thing the app
 * does. Below the fold, a "how it works" sequence, a feature list, and a
 * closing sign-in band.
 */
export function Landing() {
  usePageMeta(LANDING_META);
  const heroRef = useRef<HTMLElement>(null);
  const floatRefs = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  useHeroParallax(heroRef, floatRefs);

  const ticketRef = useRef<HTMLDivElement>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const openSignIn = () => {
    setAuthMode("sign-in");
    setSigningIn(true);
  };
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
    <div className="lp" id="top">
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
              What's inside
            </a>
            <Link className="lp-navlink" to="/document">
              Docs
            </Link>
          </nav>
        </header>

      <section className="lp-hero" ref={heroRef}>
        <Scene />
        <div className="lp-grain" aria-hidden="true" />
        <div className="lp-stage">
          <div className="lp-float lp-float--a" ref={floatRefs[0]}>
            <div className="lp-card" style={{ ["--r" as string]: "-4deg" }}>
              <span className="lp-card-label">Drafted from one sentence</span>
              <p className="lp-bubble">
                Invoice Meridian Studio for 12 hours of brand design at $95 an hour
              </p>
              <div className="lp-mini">
                <div className="lp-mini-row">
                  <span>Brand design · 12 h × $95</span>
                  <b>$1,140.00</b>
                </div>
                <div className="lp-mini-row lp-mini-row--muted">
                  <span>Due in 14 days</span>
                  <span>Draft, waiting for you</span>
                </div>
              </div>
            </div>
          </div>

          <div className="lp-float lp-float--b" ref={floatRefs[1]}>
            <div className="lp-card" style={{ ["--r" as string]: "3deg" }}>
              <span className="lp-card-label">Payments tracked</span>
              <div className="lp-inv-head">
                <span className="lp-mono">INV-0042</span>
                <span>Meridian Studio</span>
              </div>
              <div className="lp-inv-amt">$1,140.00</div>
              <div className="lp-inv-foot">Received Aug 28 · Bank transfer</div>
              <div className="lp-stamp" aria-hidden="true">
                Paid
              </div>
            </div>
          </div>

          <div className="lp-float lp-float--c" ref={floatRefs[2]}>
            <div className="lp-card" style={{ ["--r" as string]: "2.5deg" }}>
              <span className="lp-card-label">Recurring, on schedule</span>
              <div className="lp-rec-title">Monthly retainer · Northwind Co.</div>
              <div className="lp-rec-strip">
                <span className="lp-pill lp-pill--done">Sep 1 · sent</span>
                <span className="lp-pill lp-pill--next">Oct 1 · next</span>
                <span className="lp-pill">Nov 1</span>
              </div>
            </div>
          </div>

          <div className="lp-float lp-float--d" ref={floatRefs[3]}>
            <div className="lp-card" style={{ ["--r" as string]: "-3deg" }}>
              <span className="lp-card-label">Every client in one place</span>
              <div className="lp-client">
                <span className="lp-avatar" aria-hidden="true">
                  MS
                </span>
                <div>
                  <div className="lp-client-name">Meridian Studio</div>
                  <div className="lp-client-meta">6 invoices · last paid Aug 28</div>
                </div>
              </div>
              <div className="lp-client-mail lp-mono">hello@meridian.studio</div>
            </div>
          </div>

          <div className={`lp-ticket${signingIn ? " lp-ticket--open" : ""}`} ref={ticketRef}>
            <span className="lp-eyebrow lp-mono">Scaly · invoicing for freelancers and small teams</span>
            <h1 className="lp-title">
              Send the invoice.
              <br />
              Watch it come back <em>paid.</em>
            </h1>
            {!signingIn && (
              <p className="lp-lede">
                Draft invoices from a sentence, keep every client and payment in one place,
                and see the money arrive.
              </p>
            )}
            <div className="lp-tear" aria-hidden="true" />
            {signingIn ? (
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
            ) : (
              <>
                <button type="button" className="lp-signin" onClick={openSignIn}>
                  Sign in to Scaly
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M4 10h11M11 5l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <p className="lp-fineprint">New here? Signing in creates your workspace.</p>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="lp-how" id="how">
        <div className="lp-how-inner">
          <h2 className="lp-h2">How it works</h2>
          <p className="lp-what-lede">Three stops between a sentence and a paid invoice.</p>
          <ol className="lp-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="lp-step">
                <span className="lp-step-num lp-mono">{String(i + 1).padStart(2, "0")}</span>
                <div className="lp-step-body">
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
                <span className="lp-step-icon" aria-hidden="true">
                  {s.icon}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="lp-what" id="inside">
        <div className="lp-what-inner">
          <h2 className="lp-h2">What's inside</h2>
          <p className="lp-what-lede">Everything from the first draft to the day the money lands.</p>
          <ul className="lp-grid">
            {FEATURES.map((f) => (
              <li key={f.title} className={`lp-feature${f.featured ? " lp-feature--wide" : ""}`}>
                <div className="lp-feature-art" aria-hidden="true">
                  <img
                    src={f.illustration}
                    alt=""
                    width="768"
                    height="512"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div className="lp-feature-copy">
                  <span className="lp-feature-label lp-mono">{f.label}</span>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="lp-cta">
        <div className="lp-cta-inner">
          <p className="lp-eyebrow lp-mono lp-cta-eyebrow">Ready when you are</p>
          <h2 className="lp-cta-title">
            Stop chasing payments.
            <br />
            <em>Start sending them.</em>
          </h2>
          <button type="button" className="lp-signin lp-signin--cta" onClick={() => {
            openSignIn();
            // Only the below-the-fold CTA needs to navigate back to the form.
            ticketRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}>
            Sign in to Scaly
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M4 10h11M11 5l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-foot-inner">
          <span className="lp-wordmark lp-wordmark--foot">
            <TramMark />
            <span>Scaly</span>
          </span>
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

const stroke = { stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;

const STEPS = [
  {
    title: "Say what you did",
    body: "Tell the assistant the work, the hours or the flat fee, and who it's for — one sentence is enough.",
    icon: (
      <svg viewBox="0 0 28 28" {...stroke}>
        <path d="M14 4l2.2 5.8L22 12l-5.8 2.2L14 20l-2.2-5.8L6 12l5.8-2.2z" />
        <path d="M22 20l.9 2.1L25 23l-2.1.9L22 26l-.9-2.1L19 23l2.1-.9z" />
      </svg>
    ),
  },
  {
    title: "Check the draft",
    body: "Scaly matches the client, fills in the line items, and waits — nothing sends until you say go.",
    icon: (
      <svg viewBox="0 0 28 28" {...stroke}>
        <path d="M7 3h11l4 4v18H7z" />
        <path d="M18 3v4h4M11 13h7M11 17h7" />
        <path d="M10.5 21.5l2 2 4-4.5" />
      </svg>
    ),
  },
  {
    title: "Watch it get paid",
    body: "The invoice goes out, reminders run on their own, and the status flips to paid the moment it lands.",
    icon: (
      <svg viewBox="0 0 28 28" {...stroke}>
        <circle cx="14" cy="14" r="10" />
        <path d="M9.5 14.5l3 3 6-7" />
      </svg>
    ),
  },
];

const FEATURES = [
  {
    label: "Create and send",
    title: "Invoices",
    body: "Create, edit, and send invoices, then download a PDF that's ready for your client.",
    illustration: "/illustrations/invoices.webp",
  },
  {
    label: "Draft with AI",
    title: "AI assistant",
    body: "Describe the work in a sentence. Scaly drafts the invoice and waits for your go-ahead before anything is created.",
    illustration: "/illustrations/ai-assistant.webp",
  },
  {
    label: "Client records",
    title: "Customers",
    body: "Every client's details, currency, and invoice history in one place.",
    illustration: "/illustrations/customers.webp",
  },
  {
    label: "Scheduled billing",
    title: "Recurring",
    body: "Set up a retainer once. Scaly issues the invoice on schedule.",
    illustration: "/illustrations/recurring.webp",
  },
  {
    label: "Cash flow",
    title: "Dashboard",
    body: "Overdue, outstanding, and paid at a glance, with a revenue trend you can arrange how you like.",
    illustration: "/illustrations/dashboard.webp",
  },
  {
    label: "Invoice archive",
    title: "Invoices",
    body: "Every invoice you've ever sent, paged and searchable.",
    illustration: "/illustrations/history.webp",
  },
  {
    label: "Scaly network",
    title: "Business connections",
    body: "Share a connect code, send invoices directly to another Scaly business, and receive theirs in your Inbox.",
    illustration: "/illustrations/business-connections.webp",
    featured: true,
  },
];
