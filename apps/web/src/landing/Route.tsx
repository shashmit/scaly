import { useEffect, useRef } from "react";
import { demoAmounts, demoMoney, type DemoDraft } from "./demo";

/**
 * The visitor's invoice from draft to paid, as four stops on the tram line.
 * The tram runs the line once, when it first comes into view.
 */
export function Route({ draft }: { draft: DemoDraft }) {
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = line.current;
    if (!element || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    element.dataset.run = "waiting";
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      element.dataset.run = "go";
      observer.disconnect();
    }, { threshold: 0.6 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const amounts = demoAmounts(draft);
  const money = (cents: number) => demoMoney(cents, draft.currency);
  const client = draft.client.trim() || "Your client";
  const indian = draft.currency === "INR";
  const share = (cents: number) => ({ width: `${amounts.totalCents ? (cents / amounts.totalCents) * 100 : 0}%` });
  const stops = [
    { name: "Draft", owed: null, cash: 0, withheld: 0, body: "Change anything you like. A draft doesn’t count towards what you’re owed." },
    { name: "Issued", owed: amounts.totalCents, cash: 0, withheld: 0, body: "The details lock. Share the PDF yourself, or send it inside Scaly if your client uses it too." },
    { name: "Part paid", owed: amounts.totalCents - amounts.firstCents, cash: amounts.firstCents, withheld: 0,
      body: `${client} pays ${money(amounts.firstCents)} by ${indian ? "UPI" : "bank transfer"}. Record it, and the rest stays open.` },
    { name: "Paid", owed: 0, cash: amounts.firstCents + amounts.lastCents, withheld: amounts.withheldCents,
      body: `They deduct ${money(amounts.withheldCents)} ${indian ? "TDS" : "withholding tax"} and pay the last ${money(amounts.lastCents)}. Scaly keeps the tax apart from the cash.` },
  ];

  return (
    <section className="lh-route" id="how" aria-labelledby="lh-route-title">
      <Hill />
      <div className="lh-wrap">
        <h2 className="lh-h2" id="lh-route-title">Then follow it until it’s paid</h2>
        <p className="lh-lede">The same invoice, stop by stop. At each one you can see what’s still owed.</p>
        <div className="lh-line" ref={line} aria-hidden="true"><Tram /></div>
        <ol className="lh-stops">
          {stops.map(stop => (
            <li key={stop.name}>
              <h3>{stop.name}</h3>
              <p className="lh-owed">{stop.owed === null ? "Not owed yet" : stop.owed === 0 ? "Nothing owed" : `${money(stop.owed)} owed`}</p>
              <div className="lh-bar" aria-hidden="true"><span className="lh-bar-cash" style={share(stop.cash)} /><span className="lh-bar-tax" style={share(stop.withheld)} /></div>
              <p>{stop.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** The rise of the next hill. It takes the colour of the section it sits on. */
export function Hill({ flip = false }: { flip?: boolean }) {
  return (
    <svg className={`lh-hill${flip ? " lh-hill--flip" : ""}`} viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 78C210 20 470-6 760 14c270 18 470 74 680 58v49H0z" fill="currentColor" />
    </svg>
  );
}

function Tram() {
  return (
    <svg className="lh-tram" width="104" height="62" viewBox="0 0 104 62">
      <path d="M40 8V3h24v5" fill="none" stroke="#102f29" strokeWidth="3" />
      <rect x="3" y="8" width="98" height="44" rx="9" fill="#ffdeb0" stroke="#102f29" strokeWidth="3" />
      <path d="M4.500 34h95v8h-95z" fill="#b3341a" />
      <path d="M11 16h12v13H11zM27 16h12v13H27zM43 16h18v13H43zM65 16h12v13H65zM81 16h12v13H81z" fill="#102f29" />
      <circle cx="25" cy="54" r="6.500" fill="#102f29" /><circle cx="79" cy="54" r="6.500" fill="#102f29" />
    </svg>
  );
}
