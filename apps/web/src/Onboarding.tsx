import { useState } from "react";
import { Check } from "lucide-react";
import { SidebarScene } from "./components/Sidebar";
import { BusinessForm } from "./BusinessModal";
import { CustomerForm } from "./AddCustomerModal";
import { usersApi } from "./lib/api";
import type { OnboardingStep } from "./lib/onboarding";

const STEP_LABEL: Record<OnboardingStep, string> = {
  business: "Your business",
  customer: "First customer",
};

const STEP_COPY: Record<OnboardingStep, { title: string; body: string }> = {
  business: {
    title: "Add the business you invoice as",
    body: "These details print in the From block of every invoice. You can change them later under Customers.",
  },
  customer: {
    title: "Add your first customer",
    body: "Then you can bill them from the editor, or just ask: “Bill Acme 12 hours at ₹2,000”. You can skip this and add customers later.",
  },
};

/**
 * First-run wizard shown over the dashboard until the account can actually
 * issue an invoice: a sender business and at least one customer. The business
 * step cannot be dismissed, because every path to an invoice (form or
 * assistant) fails without one. The customer step can be skipped; the skip is
 * saved on the account so the wizard does not return on the next load. See
 * lib/onboarding.ts for when it appears.
 */
export function Onboarding({
  steps,
  onComplete,
}: {
  steps: OnboardingStep[];
  onComplete: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [skipping, setSkipping] = useState(false);
  const step = steps[index];
  if (!step) return null;

  const isLast = index === steps.length - 1;
  const advance = () => {
    if (isLast) onComplete();
    else setIndex(index + 1);
  };
  const skipCustomer = async () => {
    setSkipping(true);
    try {
      await usersApi.updateSettings({ onboardingCustomerSkipped: true });
    } catch {
      // Worst case the wizard asks again next load; do not trap the user here.
    } finally {
      setSkipping(false);
    }
    advance();
  };
  const copy = STEP_COPY[step];

  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <aside className="onboarding-side">
        <p className="onboarding-welcome">Welcome to Scaly. {steps.length === 1 ? "One detail" : "Two details"} and you can send your first invoice.</p>
        <ol className="onboarding-steps">
          {steps.map((s, i) => (
            <li
              key={s}
              className={`onboarding-step${i === index ? " active" : ""}${i < index ? " done" : ""}`}
              aria-current={i === index ? "step" : undefined}
            >
              <span className="onboarding-step-index">{i < index ? <Check size={14} aria-label="Done" /> : i + 1}</span>
              {STEP_LABEL[s]}
            </li>
          ))}
        </ol>
        <SidebarScene />
      </aside>
      <div className="onboarding-main">
        <div className="onboarding-card">
          <p className="onboarding-count">Step {index + 1} of {steps.length}</p>
          <h1 id="onboarding-title">{copy.title}</h1>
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
              onCancel={skipping ? undefined : skipCustomer}
              cancelLabel="Skip for now"
              submitLabel={isLast ? "Add customer and finish" : "Add customer and continue"}
            />
          )}
        </div>
      </div>
    </div>
  );
}
