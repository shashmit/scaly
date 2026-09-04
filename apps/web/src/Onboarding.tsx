import { useState } from "react";
import { BusinessForm } from "./BusinessModal";
import { CustomerForm } from "./AddCustomerModal";
import type { OnboardingStep } from "./lib/onboarding";

const STEP_LABEL: Record<OnboardingStep, string> = {
  business: "Your business",
  customer: "First customer",
};

const STEP_COPY: Record<OnboardingStep, { eyebrow: string; title: string; body: string }> = {
  business: {
    eyebrow: "From",
    title: "Create your invoicing identity",
    body:
      "Your business is your unique identity on Scaly—the name and details you use when sending invoices. Once it’s set up, you can invoice anyone, and other Scaly users can use your connect code to send invoices directly to you.",
  },
  customer: {
    eyebrow: "Bill to",
    title: "Add your first customer",
    body:
      "The assistant drafts invoices against your customers. Add one now so a request like “Bill Acme 12 hours at $95” has someone to bill.",
  },
};

/**
 * First-run wizard shown over the dashboard until the account can actually
 * issue an invoice: a sender business and at least one customer. It cannot be
 * dismissed, because every path to an invoice (form or assistant) fails
 * without these. See lib/onboarding.ts for when it appears.
 */
export function Onboarding({
  steps,
  onComplete,
}: {
  steps: OnboardingStep[];
  onComplete: () => void;
}) {
  const [index, setIndex] = useState(0);
  const step = steps[index];
  if (!step) return null;

  const isLast = index === steps.length - 1;
  const advance = () => {
    if (isLast) onComplete();
    else setIndex(index + 1);
  };
  const copy = STEP_COPY[step];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="card modal-card onboarding-card">
        <div className="onboarding-header">
          <span className="eyebrow">
            Welcome to Scaly · Step {index + 1} of {steps.length}
          </span>
          <ol className="onboarding-steps">
            {steps.map((s, i) => (
              <li
                key={s}
                className={`onboarding-step${i === index ? " active" : ""}${i < index ? " done" : ""}`}
                aria-current={i === index ? "step" : undefined}
              >
                <span className="onboarding-step-index">{i < index ? "✓" : i + 1}</span>
                {STEP_LABEL[s]}
              </li>
            ))}
          </ol>
        </div>
        <span className="eyebrow">{copy.eyebrow}</span>
        <h2 id="onboarding-title">{copy.title}</h2>
        <p className="onboarding-body">{copy.body}</p>
        {step === "business" ? (
          <BusinessForm
            key="business"
            onSuccess={advance}
            submitLabel={isLast ? "Save and finish" : "Save and continue"}
          />
        ) : (
          <CustomerForm
            key="customer"
            onSuccess={advance}
            submitLabel={isLast ? "Add customer and finish" : "Add customer and continue"}
          />
        )}
      </div>
    </div>
  );
}
