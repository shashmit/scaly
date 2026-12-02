import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { SignedIn, SignedOut } from "@clerk/clerk-react";
import "../landing/landing.css";
import { FooterLinks } from "../landing/PublicFooter";

type DocSectionLink = { id: string; label: string };

export function DocumentLayout({ sections, staticRender, children }: {
  sections: readonly DocSectionLink[];
  staticRender: boolean;
  children: ReactNode;
}) {
  const { hash } = useLocation();
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    const anchor = hash.slice(1);
    if (sections.some(section => section.id === anchor)) {
      document.getElementById(anchor)?.scrollIntoView();
      setActive(anchor);
    }
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActive(visible.target.id);
    }, { rootMargin: "-96px 0px -66% 0px" });
    for (const section of sections) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [hash, sections]);

  return (
    <div className="lp doc">
      <header className="lp-nav doc-nav">
        <Link className="lp-wordmark" to="/">
          <TramMark />
          <span>Scaly</span>
        </Link>
        <nav className="lp-navlinks" aria-label="Account">
          {staticRender ? <Link className="lp-navlink" to="/">Sign in</Link> : (
            <>
              <SignedIn><Link className="lp-navlink" to="/dashboard">Back to app</Link></SignedIn>
              <SignedOut><Link className="lp-navlink" to="/">Sign in</Link></SignedOut>
            </>
          )}
        </nav>
      </header>

      <div className="doc-shell">
        <nav className="doc-toc" aria-label="On this page">
          <span className="eyebrow doc-toc-title">On this page</span>
          <ol className="doc-toc-list">
            {sections.map(section => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className={`doc-toc-link ${active === section.id ? "doc-toc-link--active" : ""}`}
                  aria-current={active === section.id ? "location" : undefined}
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <main className="doc-main">{children}</main>
      </div>

      <footer className="lp-foot">
        <picture style={{ display: "contents" }}>
          <source type="image/avif" srcSet="/illustrations/footer-landscape.avif" />
          <img className="lp-foot-art" src="/illustrations/footer-landscape.webp" alt="" width={2172} height={724} loading="lazy" decoding="async" />
        </picture>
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

export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="doc-section" id={id}>
      <h2 className="doc-h2">{title}</h2>
      {children}
    </section>
  );
}

/** A real sequence, so the numbers carry information. */
export function Steps({ items }: { items: Array<{ title: string; body: string }> }) {
  return (
    <ol className="doc-steps">
      {items.map((item, i) => (
        <li key={item.title} className="doc-step">
          <span className="doc-step-num mono">{i + 1}</span>
          <div>
            <h3 className="doc-step-title">{item.title}</h3>
            <p className="doc-step-body">{item.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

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
