import { useId, useState } from "react";
import { businessesApi } from "./lib/api";
import { invalidateBusinesses, type Business } from "./lib/business";
import { useFeedback } from "./components/Feedback";

interface BusinessFormProps {
  onSuccess: (business: any) => void;
  /** Omit to hide the Cancel button, as the onboarding wizard does. */
  onCancel?: () => void;
  business?: Business & { _id?: string };
  submitLabel?: string;
}

interface BusinessModalProps {
  onClose: () => void;
  onSuccess: (business: any) => void;
  business?: Business & { _id?: string };
}

/**
 * The sender form on its own, shared by the modal and the onboarding wizard.
 * Deliberately shaped like CustomerForm — the two sides of an invoice should
 * feel the same to fill in.
 */
export function BusinessForm({ onSuccess, onCancel, business, submitLabel }: BusinessFormProps) {
  const isEdit = !!business?._id;
  const addressId = useId();
  const [shippingSameAsBilling, setShippingSameAsBilling] = useState(business?.shippingSameAsBilling ?? !business);
  const [loading, setLoading] = useState(false);
  const { showLoading, updateToast } = useFeedback();
  const [values, setValues] = useState({
    name: business?.name ?? "",
    email: business?.email ?? "",
    phone: business?.phone ?? "",
    taxId: business?.taxId ?? "",
    billingAddress: business?.billingAddress ?? business?.address ?? "",
    shippingAddress: business?.shippingAddress ?? "",
    message: business?.message ?? "",
  });

  const set = (key: keyof typeof values) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!values.name.trim()) return;

    const toastId = showLoading({
      title: isEdit ? "Updating business" : "Adding business",
      message: "Saving sender details...",
    });
    try {
      setLoading(true);
      let id = business?._id;
      const data = { ...values, shippingSameAsBilling, shippingAddress: shippingSameAsBilling ? values.billingAddress : values.shippingAddress };
      if (isEdit) {
        await businessesApi.update(id!, data);
      } else {
        const res = await businessesApi.create(data);
        id = res.businessId;
      }
      invalidateBusinesses();
      onSuccess({ ...data, address: data.billingAddress, _id: id });
      updateToast(toastId, {
        variant: "success",
        title: isEdit ? "Business updated" : "Business added",
        message: isEdit
          ? "Future invoices use these details. Already-issued invoices keep theirs."
          : "You can now invoice as this business.",
        duration: 3500,
        persist: false,
      });
    } catch (err: any) {
      updateToast(toastId, {
        variant: "error",
        title: "Save failed",
        message: err?.message || "Unable to save the business.",
        duration: 5000,
        persist: false,
      });
    } finally {
      setLoading(false);
    }
  };


  return (
    <form onSubmit={handleSubmit}>
      <div style={{ marginBottom: '1rem' }}>
        <label className="field-label">Business name *</label>
        <input value={values.name} onChange={set("name")} className="field-input" placeholder="Acme Studio LLC" />
      </div>

      <div className="form-grid-2" style={{ marginBottom: '1rem' }}>
        <div>
          <label className="field-label">Billing email</label>
          <input value={values.email} onChange={set("email")} className="field-input" placeholder="billing@acme.com" />
        </div>
        <div>
          <label className="field-label">Phone</label>
          <input value={values.phone} onChange={set("phone")} className="field-input" placeholder="+1 555 010 1234" />
        </div>
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <label className="field-label">Tax ID / GST number</label>
        <input value={values.taxId} onChange={set("taxId")} className="field-input" placeholder="22AAAAA0000A1Z5" />
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <label className="field-label" htmlFor={`${addressId}-billing`}>Billing address</label>
        <textarea
          id={`${addressId}-billing`}
          value={values.billingAddress}
          onChange={set("billingAddress")}
          maxLength={400}
          rows={3}
          className="field-input" style={{ resize: 'vertical' }}
          placeholder={"12 Market Street\nSuite 400\nSan Francisco, CA 94103"}
        />
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <label className="field-label" htmlFor={`${addressId}-shipping`}>Shipping address</label>
        <label className="text-sm" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
          <input type="checkbox" checked={shippingSameAsBilling} onChange={e => setShippingSameAsBilling(e.target.checked)} />
          Same as billing
        </label>
        <textarea id={`${addressId}-shipping`} value={shippingSameAsBilling ? values.billingAddress : values.shippingAddress}
          onChange={set("shippingAddress")} disabled={shippingSameAsBilling} maxLength={400} rows={3}
          className="field-input" style={{ resize: 'vertical' }} placeholder="Delivery address" />
        {isEdit && <p className="settings-help">Changes apply to new invoices. Issued invoices keep the details they were sent with.</p>}
      </div>

      <div style={{ marginBottom: '1.5rem' }}>
        <label className="field-label">Additional details</label>
        <textarea
          value={values.message}
          onChange={set("message")}
          rows={3}
          className="field-input" style={{ resize: 'vertical' }}
          placeholder={"Bank: HDFC 0001234567890, IFSC HDFC0000123\nPayment due within 15 days"}
        />
        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          Printed under the From block on invoices from this business.
        </span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
        {onCancel && <button type="button" onClick={onCancel} className="ghostButton">Cancel</button>}
        <button type="submit" className="primaryButton" disabled={loading || !values.name.trim()}>
          {loading ? "Saving..." : submitLabel ?? (isEdit ? "Save changes" : "Add business")}
        </button>
      </div>
    </form>
  );
}

/** Add/edit one sender business in a modal. */
export function BusinessModal({ onClose, onSuccess, business }: BusinessModalProps) {
  const isEdit = !!business?._id;
  return (
    <div className="modal-backdrop">
      <div className="card modal-card" style={{ width: 'min(520px, 100%)' }}>
        <span className="eyebrow">Your own business, shown as From</span>
        <h2 style={{ margin: "0.2rem 0 1.25rem" }}>{isEdit ? "Edit business" : "New business"}</h2>
        <BusinessForm
          business={business}
          onSuccess={(saved) => {
            onSuccess(saved);
            onClose();
          }}
          onCancel={onClose}
        />
      </div>
    </div>
  );
}
