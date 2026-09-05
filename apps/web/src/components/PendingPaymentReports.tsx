export interface PendingPaymentReport {
  reportId: string;
  invoiceId: string;
  invoiceNumber: string;
  currency: string;
  payerName: string;
  totalCents: number;
  amountCents: number;
  withholdingCents: number;
  withholdingRate?: number;
  withholdingBaseCents?: number;
  paidAt: string;
  method?: string;
  reference?: string;
  reportedAt: string;
}

interface Props {
  reports: PendingPaymentReport[];
  busy?: boolean;
  onReview: (reportId: string, action: "confirm" | "reject") => void;
  onOpen: (invoiceId: string) => void;
}

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

/**
 * Inbox notifications for the issuer: a connected business says it paid one of
 * my invoices, possibly deducting TDS. Confirming records the payment and its
 * withholding on my books; rejecting leaves the balance untouched.
 */
export function PendingPaymentReports({ reports, busy = false, onReview, onOpen }: Props) {
  if (reports.length === 0) return null;
  return (
    <section className="card inbox-list-card inbox-reports" aria-label="Payments reported to you">
      <div className="inbox-reports-header">
        <h2 className="inbox-reports-title">Payments reported to you</h2>
        <p className="text-muted text-sm">
          Confirm to record the cash and any TDS the payer deducted. Your balance changes only when you confirm.
        </p>
      </div>
      <ul className="inbox-reports-list">
        {reports.map((report) => (
          <li key={report.reportId} className="inbox-report">
            <button type="button" className="inbox-report-summary" onClick={() => onOpen(report.invoiceId)}>
              <span className="inbox-report-payer">{report.payerName}</span>
              <span className="text-muted">
                {" "}paid <span className="mono">{report.invoiceNumber}</span> · invoiced {money(report.totalCents, report.currency)}
              </span>
              <span className="inbox-report-amounts">
                <span>Cash {money(report.amountCents, report.currency)}</span>
                <span>
                  TDS {money(report.withholdingCents, report.currency)}
                  {report.withholdingRate != null && ` (${report.withholdingRate}%)`}
                </span>
                <span className="text-muted">Paid {report.paidAt}{report.reference ? ` · ${report.reference}` : ""}</span>
              </span>
            </button>
            <div className="inbox-report-actions">
              <button type="button" className="primaryButton" disabled={busy} onClick={() => onReview(report.reportId, "confirm")}>
                Confirm
              </button>
              <button type="button" className="secondaryButton" disabled={busy} onClick={() => onReview(report.reportId, "reject")}>
                Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
