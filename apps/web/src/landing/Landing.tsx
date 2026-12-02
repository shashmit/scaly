import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SignIn, SignUp } from "@clerk/clerk-react";
import "./landing.css";
import { usePageMeta } from "../lib/pageMeta";
import { LANDING_FAQ } from "./faq";
import { FooterLinks } from "./PublicFooter";

export const LANDING_META = {
  title: "Scaly — AI Invoicing for Freelancers & Small Teams",
  description:
    "Describe the work in a sentence and Scaly drafts the invoice. Review it, download a PDF in one of seven templates, and track every payment until it is settled.",
  path: "/",
};

// Content stays visible without animation support or when motion is reduced.
function useStepReveals() {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list || !("IntersectionObserver" in window)) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let observer: IntersectionObserver | undefined;
    const setup = () => {
      observer?.disconnect();
      list.removeAttribute("data-reveal-ready");
      if (motion.matches) return;
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-revealed");
          observer?.unobserve(entry.target);
        });
      }, { threshold: 0.15 });
      list.setAttribute("data-reveal-ready", "");
      Array.from(list.children).forEach((step) => observer?.observe(step));
    };
    setup();
    motion.addEventListener("change", setup);
    return () => {
      observer?.disconnect();
      motion.removeEventListener("change", setup);
      list.removeAttribute("data-reveal-ready");
    };
  }, []);
  return ref;
}

/**
 * Signed-out landing. The sign-in ticket sits in the middle of an illustrated
 * landscape. Below the fold, an invoice sequence, a feature stack, and an
 * illustrated footer with a closing sign-in.
 */
export function Landing() {
  usePageMeta(LANDING_META);
  const stepsRef = useStepReveals();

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
              What's inside
            </a>
            <Link className="lp-navlink" to="/document">
              Docs
            </Link>
          </nav>
        </header>

      <section className="lp-hero">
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
        <div className="lp-stage">
          <div className={`lp-ticket${signingIn ? " lp-ticket--open" : ""}`} ref={ticketRef}>
            <span className="lp-eyebrow lp-mono">Scaly · invoicing for freelancers and small teams</span>
            <h1 className="lp-title">
              Less paperwork.
              <br />
              More room for <em>your work.</em>
            </h1>
            {!signingIn && (
              <p className="lp-lede">
                Describe the job in a sentence and Scaly drafts the invoice. Review it,
                download the PDF, and track every payment until it is settled.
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
          <header className="lp-section-intro">
            <p className="lp-section-kicker lp-mono">How it works</p>
            <h2 className="lp-h2">A sentence in.<br /><em>An invoice out.</em></h2>
            <p className="lp-what-lede">Three stops between finishing the work and marking it paid.</p>
            <span className="lp-journey-note lp-mono"><TramMark /> Nothing is created until you confirm it.</span>
          </header>
          <ol className="lp-steps" ref={stepsRef}>
            {STEPS.map((s, i) => (
              <li key={s.title} className="lp-step">
                <span className="lp-step-num lp-mono">{String(i + 1).padStart(2, "0")}</span>
                <div className="lp-step-body">
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
                <div className="lp-step-example">
                  <span className="lp-step-example-label lp-mono">{s.exampleLabel}</span>
                  {s.example}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="lp-what" id="inside">
        <div className="lp-what-inner">
          <header className="lp-section-intro">
            <p className="lp-section-kicker lp-mono">What's inside</p>
            <h2 className="lp-h2">A little less<br /><em>to juggle.</em></h2>
            <p className="lp-what-lede">From the first draft to the last payment, in one place.</p>
            <span className="lp-stack-hint lp-mono" aria-hidden="true">Keep scrolling <span>↓</span></span>
          </header>
          <ul className="lp-grid">
            {FEATURES.map((f, i) => (
              <li key={`${f.label}-${f.title}`} className="lp-feature" style={{ ["--stack-index" as string]: i }}>
                <div className="lp-feature-tab">
                  <span className="lp-feature-label lp-mono">{f.label}</span>
                  <span className="lp-feature-count lp-mono" aria-hidden="true">{String(i + 1).padStart(2, "0")} / {String(FEATURES.length).padStart(2, "0")}</span>
                </div>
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
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="lp-faq" id="faq" aria-labelledby="lp-faq-title">
        <div className="lp-faq-inner">
          <h2 className="lp-h2" id="lp-faq-title">Questions, answered plainly</h2>
          <div className="lp-faq-list">
            {LANDING_FAQ.map((item) => (
              <details key={item.q} className="lp-faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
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
          <p className="lp-eyebrow lp-mono lp-cta-eyebrow">Ready when you are</p>
          <h2 className="lp-cta-title">
            Send the invoice.
            <br />
            <em>Get back to work.</em>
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

const STEPS = [
  {
    title: "Say what you did",
    body: "Tell the assistant the work, the amount and who it is for. One sentence is enough, or attach an invoice you already have and reuse its details.",
    exampleLabel: "You say",
    example: <p className="lp-example-prompt">“Invoice Kaveri Studio ₹40,678 for brand design, plus 18% GST.”</p>,
  },
  {
    title: "Check the draft",
    body: "Scaly matches the client, fills in the line items and tax, and waits. Open the draft in the editor to change anything. Nothing exists until you confirm it.",
    exampleLabel: "Your draft",
    example: <div className="lp-example-invoice"><span>Kaveri Studio <small>Brand design · GST included</small></span><strong>₹48,000</strong><span className="lp-example-status">Waiting for your review</span></div>,
  },
  {
    title: "Send it, then track it",
    body: "Pick a template and download the PDF, or send it straight to a client who also uses Scaly. Record each payment as it arrives, in full or in part, and the invoice settles itself.",
    exampleLabel: "Payment received",
    example: <div className="lp-example-paid"><span className="lp-example-check" aria-hidden="true">✓</span><span>₹48,000 <small>Paid · UPI</small></span><span className="lp-mono">All settled.</span></div>,
  },
];

const FEATURES = [
  {
    label: "Create and export",
    title: "Invoices",
    body: "Build an invoice on one sheet: line items, payment terms, tax as a rate or an amount, a discount if you need one. Choose from seven templates and download a print-ready PDF.",
    illustration: "/illustrations/invoices.webp",
  },
  {
    label: "Draft with AI",
    title: "AI assistant",
    body: "Describe the work, or attach an invoice you already have. Scaly drafts it, tells you which client it matched, and waits for your go-ahead.",
    illustration: "/illustrations/ai-assistant.webp",
  },
  {
    label: "Client records",
    title: "Customers",
    body: "Each client's details, billing currency and invoices in one place. Bill in eight currencies, from more than one business of your own.",
    illustration: "/illustrations/customers.webp",
  },
  {
    label: "Scheduled billing",
    title: "Recurring",
    body: "Set up a retainer once, from weekly to yearly. Scaly prepares each invoice as a draft on schedule, ready for you to review and issue.",
    illustration: "/illustrations/recurring.webp",
  },
  {
    label: "Cash flow",
    title: "Dashboard and analytics",
    body: "See what is overdue, what is outstanding and what came in this month. Analytics sets twelve months of money received beside money paid.",
    illustration: "/illustrations/dashboard.webp",
  },
  {
    label: "Payment tracking",
    title: "Payments and history",
    body: "Record full or part payments against any invoice, including tax deducted at source. Every invoice stays on file, filtered by status or grouped by client.",
    illustration: "/illustrations/history.webp",
  },
  {
    label: "Scaly network",
    title: "Business connections",
    body: "Share a connect code with a client or supplier who uses Scaly. Invoices arrive in each other's inbox, and they can report a payment for you to confirm.",
    illustration: "/illustrations/business-connections.webp",
  },
];
