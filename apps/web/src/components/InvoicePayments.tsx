import { useEffect, useRef, useState } from "react";
import { paymentsApi } from "../lib/api";
import { calculateSettlement, createOperationIdentity } from "../lib/paymentForm";
import { activityFor, balanceSegments, type ActivityRow } from "../lib/invoiceActivity";
import { roundedProduct } from "../../../../convex/lib/finance";
import { formatMoney, splitMoney } from "../lib/format";

/** A headline amount with its cents set quieter than the whole part. */
function Figure({ text }: { text: string }) {
  const [whole, cents] = splitMoney(text);
  return <>{whole}{cents && <span className="money-cents">{cents}</span>}</>;
}

type Ledger = Awaited<ReturnType<typeof paymentsApi.listByInvoice>>;
type Money = (cents: number) => string;
type Props = {
  invoice: any;
  mode: "owner" | "received";
  readOnly?: boolean;
  /** The connected business this invoice went to, when known — names the "Sent" row. */
  counterparty?: string;
  onChanged: () => Promise<void>;
};

/**
 * The right-hand column of an open invoice: what is still owed, the one action
 * the reader can take about it, and everything that has happened so far.
 */
export function InvoicePayments({ invoice, mode, readOnly, counterparty, onChanged }: Props) {
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [awaitingRefresh, setAwaitingRefresh] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [gross, setGross] = useState("");
  // TDS is opt-in behind a toggle; with it off the rate and base are ignored.
  const [deductTds, setDeductTds] = useState(false);
  const [rate, setRate] = useState("0");
  const [base, setBase] = useState("remaining");
  const [customBase, setCustomBase] = useState("");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const operation = useRef(createOperationIdentity());
  const reportOperations = useRef(new Map<string, ReturnType<typeof createOperationIdentity>>());
  const money: Money = (cents) => formatMoney(cents, invoice.currency);
  // The form always starts from what is still owed after the latest change.
  const show = (data: Ledger) => {
    setLedger(data);
    setGross((data.balance.remainingCents / 100).toFixed(2));
  };
  const refresh = async () => show(await paymentsApi.listByInvoice(invoice._id));
  useEffect(() => {
    let current = true;
    paymentsApi.listByInvoice(invoice._id).then(data => {
      if (current) show(data);
    }).catch(err => { if (current) setError(err.message || "Unable to load payments."); });
    return () => { current = false; };
    // Issuing, sending or voiding adds to the activity below without remounting.
  }, [invoice._id, invoice.status, invoice.sentAt]);

  const remaining = ledger?.balance.remainingCents ?? 0;
  const majorToCents = (value: string) => {
    try { return roundedProduct(Number(value), 100); } catch { return NaN; }
  };
  const grossCents = majorToCents(gross);
  const baseCents = base === "remaining" ? remaining : base === "subtotal" ? invoice.subtotalCents : base === "total" ? invoice.totalCents : majorToCents(customBase);
  let settlement: { amountCents: number; withholdingCents: number } | null = null;
  let validation = "";
  try { settlement = calculateSettlement({ grossCents, baseCents, rate: rate.trim() ? Number(rate) : NaN, remainingCents: remaining, deductTds }); }
  catch (err) { validation = (err as Error).message; }
  // One report at a time: the sender has to answer it before another is accepted.
  const reportPending = mode === "received" && Boolean(ledger?.reports.some(report => report.status === "pending"));
  const canPay = !reportPending && (mode === "received" || !readOnly) && ["sent", "overdue"].includes(invoice.status) && remaining > 0;
  const payload = { invoiceId: invoice._id, ...settlement, withholdingRate: deductTds ? Number(rate) : 0, withholdingBaseCents: deductTds ? baseCents : 0, paidAt, method: method.trim() || undefined, reference: reference.trim() || undefined };
  // Register each edit, including edits made after an uncertain network result.
  const operationId = operation.current.forPayload(JSON.stringify({ ...payload, gross, rate, base, customBase, deductTds }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settlement || busy || awaitingRefresh) return;
    setBusy(true); setError("");
    try {
      await (mode === "received" ? paymentsApi.report : paymentsApi.record)({ ...payload, operationId });
      operation.current.succeeded();
      setAwaitingRefresh(true);
      await refresh();
      await onChanged();
      setAwaitingRefresh(false);
      setFormOpen(false);
    } catch (err) { setError((err as Error).message || "Unable to save payment. Retry with the same details."); }
    finally { setBusy(false); }
  };
  const reviewReport = async (id: string, action: "confirm" | "reject") => {
    if (busy || awaitingRefresh) return;
    const key = `${id}:${action}`;
    let identity = reportOperations.current.get(key);
    if (!identity) { identity = createOperationIdentity(); reportOperations.current.set(key, identity); }
    setBusy(true); setError("");
    try {
      await (action === "confirm" ? paymentsApi.confirmReport : paymentsApi.rejectReport)(id, identity.forPayload(key));
      identity.succeeded();
      setAwaitingRefresh(true);
      await refresh(); await onChanged();
      setAwaitingRefresh(false);
    } catch (err) { setError((err as Error).message || "Unable to review this report."); }
    finally { setBusy(false); }
  };
  const refreshDetails = async () => {
    setBusy(true);
    try { await refresh(); await onChanged(); setError(""); setAwaitingRefresh(false); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const disabled = busy || awaitingRefresh;
  const verb = mode === "received" ? "Report a payment" : "Record a payment";

  return <section className="card invoice-payments" aria-label="Payments and activity">
    <h3>Payments and activity</h3>
    {error && <p className="invoice-payments-notice" role="alert">{error}</p>}
    {awaitingRefresh && <p className="invoice-payments-notice" role="status">
      <span>Saved. Refresh before making another change.</span>
      <button type="button" className="secondaryButton" disabled={busy} onClick={() => void refreshDetails()}>Refresh</button>
    </p>}
    {!ledger ? <p className="activity-empty">{error ? "Payment details are unavailable. Reopen this invoice to retry." : "Loading payment details…"}</p> : <>
      <BalanceSummary balance={ledger.balance} totalCents={invoice.totalCents} money={money} status={invoice.status} />

      {canPay && <div className="payments-action">
        {!formOpen ? <>
          <button type="button" className="primaryButton" onClick={() => setFormOpen(true)}>{verb}</button>
          {mode === "received" && <p className="payments-action-hint">The sender confirms your report before the balance changes.</p>}
        </> : <form className="payments-form" onSubmit={submit} aria-label={verb}>
          <fieldset disabled={disabled}>
            <label className="span-2">
              <span className="field-label">{deductTds ? "Amount settled, including TDS" : "Amount settled"}</span>
              <input className="field-input" type="number" min="0.01" step="0.01" required value={gross} onChange={e => setGross(e.target.value)} autoFocus />
            </label>
            <label>
              <span className="field-label">Payment date</span>
              <input className="field-input" type="date" required value={paidAt} onChange={e => setPaidAt(e.target.value)} />
            </label>
            <label className="payments-form-check">
              <input type="checkbox" checked={deductTds} onChange={e => setDeductTds(e.target.checked)} />
              Deduct TDS (tax)
            </label>
            {deductTds && <>
              <label>
                <span className="field-label">TDS rate (%)</span>
                <input className="field-input" type="number" min="0" max="100" step="any" required value={rate} onChange={e => setRate(e.target.value)} />
              </label>
              <label>
                <span className="field-label">TDS calculated on</span>
                <select className="field-input" value={base} onChange={e => setBase(e.target.value)}>
                  <option value="remaining">Outstanding balance</option><option value="subtotal">Invoice subtotal</option><option value="total">Invoice total</option><option value="custom">Custom amount</option>
                </select>
              </label>
              {base === "custom" && <label className="span-2">
                <span className="field-label">Custom TDS base</span>
                <input className="field-input" type="number" min="0" step="0.01" required value={customBase} onChange={e => setCustomBase(e.target.value)} />
              </label>}
            </>}
            <label>
              <span className="field-label">Method <span className="field-optional">optional</span></span>
              <input className="field-input" value={method} onChange={e => setMethod(e.target.value)} placeholder="Bank transfer, cash…" />
            </label>
            <label>
              <span className="field-label">Reference <span className="field-optional">optional</span></span>
              <input className="field-input" value={reference} onChange={e => setReference(e.target.value)} />
            </label>
          </fieldset>
          {settlement
            ? <p className="payments-form-summary">Cash <strong>{money(settlement.amountCents)}</strong>{deductTds && <> · TDS <strong>{money(settlement.withholdingCents)}</strong> on {money(baseCents)}</>}. Lower the amount for a partial payment.</p>
            : <p className="payments-form-summary" role="status">{validation}</p>}
          <div className="payments-form-actions">
            <button type="button" className="ghostButton" disabled={busy} onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className="primaryButton" disabled={disabled || !settlement}>{busy ? "Saving…" : mode === "received" ? "Submit report" : "Record payment"}</button>
          </div>
        </form>}
      </div>}

      <ActivityTimeline
        rows={activityFor(ledger, { mode, readOnly, money, counterparty })}
        busy={disabled}
        onReview={(id, action) => void reviewReport(id, action)}
      />
    </>}
  </section>;
}

/** Outstanding first, then a bar for how the total splits, then the numbers behind it. */
export function BalanceSummary({ balance, totalCents, money, status }: { balance: Ledger["balance"]; totalCents: number; money: Money; status?: string }) {
  const parts = balanceSegments(balance, totalCents);
  const pct = (share: number) => `${Math.round(share * 1000) / 10}%`;
  // Nothing is owed on an invoice that has not been issued, or that was voided.
  if (status === "draft" || status === "void") {
    return (
      <div className="payments-balance">
        <span className="eyebrow">{status === "draft" ? "Invoice total" : "Balance"}</span>
        <div className="payments-balance-figure mono">{status === "draft" ? <Figure text={money(totalCents)} /> : "Void"}</div>
        <p className="payments-balance-note">
          {status === "draft" ? "Not owed yet. Issue the invoice to start tracking payment." : "This invoice was voided and is no longer owed."}
        </p>
      </div>
    );
  }
  return (
    <div className={parts.settled ? "payments-balance payments-balance--settled" : "payments-balance"}>
      <span className="eyebrow">{parts.settled ? "Balance" : "Outstanding"}</span>
      <div className="payments-balance-figure mono">{parts.settled ? "Settled" : <Figure text={money(balance.remainingCents)} />}</div>
      <div className="payments-balance-bar" aria-hidden="true">
        <span className="is-cash" style={{ width: pct(parts.cash) }} />
        <span className="is-withheld" style={{ width: pct(parts.withheld) }} />
        {parts.unverified > 0 && <span className="is-unverified" style={{ width: pct(parts.unverified) }} />}
      </div>
      <dl className="payments-balance-split">
        <div className="is-cash"><dt>Cash received</dt><dd className="mono">{money(balance.cashCents)}</dd></div>
        <div className="is-withheld"><dt>TDS withheld</dt><dd className="mono">{money(balance.withheldCents)}</dd></div>
        {!!balance.unverifiedCents && <div><dt>Legacy unverified</dt><dd className="mono">{money(balance.unverifiedCents)}</dd></div>}
      </dl>
    </div>
  );
}

/** One list for payments, reports and lifecycle events, newest first. */
export function ActivityTimeline({ rows, busy, onReview }: {
  rows: ActivityRow[];
  busy: boolean;
  onReview: (reportId: string, action: "confirm" | "reject") => void;
}) {
  return (
    <div className="activity">
      <h4>Activity</h4>
      {rows.length === 0
        ? <p className="activity-empty">No activity yet.</p>
        : <ol className="activity-list">
          {rows.map(row => (
            <li key={row.id} className={`activity-row activity-row--${row.tone}`}>
              <span className="activity-row-title">{row.title}</span>
              {row.amount ? <span className="activity-row-amount mono">{row.amount}</span> : <span />}
              <span className="activity-row-meta">
                <time dateTime={row.at}>{row.date}</time>
                {row.detail && <> · {row.detail}</>}
              </span>
              {row.review && <div className="activity-row-review">
                <button type="button" className="secondaryButton" disabled={busy} onClick={() => onReview(row.review!.reportId, "confirm")}>Confirm</button>
                <button type="button" className="ghostButton" disabled={busy} onClick={() => onReview(row.review!.reportId, "reject")}>Reject</button>
              </div>}
            </li>
          ))}
        </ol>}
    </div>
  );
}
