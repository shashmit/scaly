import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { customersApi } from "./lib/api";
import { CURRENCIES } from "./lib/constants";
import { useFeedback } from "./components/Feedback";

const customerSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  billingAddress: z.string().optional(),
  shippingAddress: z.string().optional(),
  taxId: z.string().optional(),
  gstNumber: z.string().optional(),
  currency: z.string().optional(),
  // Whether each address prints on the invoice. Default on for new customers.
  showBillingAddress: z.boolean().optional(),
  showShippingAddress: z.boolean().optional(),
  message: z.string().optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;

interface CustomerFormProps {
  /** Called with the saved customer (including its id) once the request succeeds. */
  onSuccess: (customer: any) => void;
  /** Omit to hide the secondary button entirely. */
  onCancel?: () => void;
  /** Text for the secondary button; the onboarding wizard uses it as "Skip for now". */
  cancelLabel?: string;
  customer?: any;
  submitLabel?: string;
}

interface AddCustomerModalProps {
  onClose: () => void;
  onSuccess: (customer: any) => void;
  customer?: any;
}

/**
 * The customer form on its own, shared by the modal and the onboarding wizard
 * so the two never drift apart on fields or validation.
 */
export function CustomerForm({ onSuccess, onCancel, cancelLabel, customer, submitLabel }: CustomerFormProps) {
  const [loading, setLoading] = useState(false);
  const { showLoading, updateToast, showAlert } = useFeedback();
  const { register, handleSubmit, formState: { errors } } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: customer ? {
      name: customer.name,
      email: customer.email || "",
      phone: customer.phone || "",
      billingAddress: customer.billingAddress || "",
      shippingAddress: customer.shippingAddress || "",
      taxId: customer.taxId || customer.customerTaxId || "",
      gstNumber: customer.gstNumber || customer.customerGst || "",
      // Blank is "Account default". Showing USD here used to save it as the
      // customer's own currency the first time anything else was edited.
      currency: customer.currency || "",
      // Absent on customers created before the toggles existed, which means show.
      showBillingAddress: customer.showBillingAddress ?? true,
      showShippingAddress: customer.showShippingAddress ?? true,
      message: customer.message || "",
    } : {
      showBillingAddress: true,
      showShippingAddress: true,
    },
  });

  const onSubmit = async (data: CustomerFormValues) => {
    const isEdit = !!customer;
    const toastId = showLoading({
      title: isEdit ? "Updating customer" : "Creating customer",
      message: isEdit ? "Updating customer profile..." : "Saving customer profile...",
    });
    try {
      setLoading(true);
      // Editing sends emptied fields as "" so the server clears them; dropping
      // them left the old value saved while the table showed it gone.
      const payload = isEdit ? data : Object.fromEntries(
        Object.entries(data).filter(([_, v]) => v !== "")
      );

      let res: any;
      if (isEdit) {
        await customersApi.update(customer._id, payload);
        res = { customerId: customer._id };
      } else {
        res = await customersApi.create(payload);
      }
      
      onSuccess({ ...payload, _id: res.customerId });
      updateToast(toastId, {
        variant: "success",
        title: isEdit ? "Customer updated" : "Customer added",
        message: isEdit ? "Customer profile updated." : "New customer profile created.",
        duration: 3000,
        persist: false,
      });
    } catch (err) {
      const reason = err instanceof Error && err.message ? err.message : "Please try again.";
      console.error(isEdit ? "Failed to update customer" : "Failed to create customer", err);
      updateToast(toastId, {
        variant: "error",
        title: isEdit ? "Update failed" : "Create failed",
        message: reason,
        duration: 4000,
        persist: false,
      });
      await showAlert({
        title: isEdit ? "Update failed" : "Create failed",
        message: reason,
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <div style={{ marginBottom: '1rem' }}>
        <label className="field-label">Name *</label>
        <input {...register("name")} className="field-input" />
        {errors.name && <span style={{ color: 'var(--text-error)', fontSize: '0.8rem' }}>{errors.name.message}</span>}
      </div>

      <div className="form-grid-2" style={{ marginBottom: '1rem' }}>
        <div>
          <label className="field-label">Email</label>
          <input {...register("email")} className="field-input" />
          {errors.email && <span style={{ color: 'var(--text-error)', fontSize: '0.8rem' }}>{errors.email.message}</span>}
        </div>
        <div>
          <label className="field-label">Phone</label>
          <input {...register("phone")} className="field-input" />
        </div>
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
          <label className="field-label" style={{ marginBottom: 0 }}>Billing address</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 400, cursor: 'pointer' }}>
            <input type="checkbox" {...register("showBillingAddress")} style={{ margin: 0, cursor: 'pointer' }} />
            Show on invoice
          </label>
        </div>
        <textarea {...register("billingAddress")} rows={3} className="field-input" placeholder="Street, City, State, Zip" />
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
          <label className="field-label" style={{ marginBottom: 0 }}>Shipping address</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 400, cursor: 'pointer' }}>
            <input type="checkbox" {...register("showShippingAddress")} style={{ margin: 0, cursor: 'pointer' }} />
            Show on invoice
          </label>
        </div>
        <textarea {...register("shippingAddress")} rows={3} className="field-input" placeholder="Street, City, State, Zip" />
      </div>

      <div className="form-grid-2" style={{ marginBottom: '1.5rem' }}>
        <div>
          <label className="field-label">Tax ID / PAN</label>
          <input {...register("taxId")} className="field-input" />
        </div>
        <div>
          <label className="field-label">GST number</label>
          <input {...register("gstNumber")} className="field-input" />
        </div>
      </div>

      <div style={{ marginBottom: '1rem' }}>
        <label className="field-label">Additional details</label>
        <textarea
          {...register("message")}
          rows={3}
          className="field-input"
          style={{ resize: 'vertical' }}
          placeholder="PO number, attention line, delivery instructions..."
        />
        <span className="field-hint">
          Printed under Bill To on this customer's invoices.
        </span>
      </div>

      <div style={{ marginBottom: '1.5rem' }}>
         <label className="field-label">Currency</label>
         <select {...register("currency")} className="field-input">
           <option value="">Account default</option>
           {CURRENCIES.map(c => (
             <option key={c.code} value={c.code}>{c.code}, {c.name}</option>
           ))}
         </select>
         <span className="field-hint">Invoices for this customer use this currency instead of your default.</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
        {onCancel && <button type="button" onClick={onCancel} className="ghostButton">{cancelLabel ?? "Cancel"}</button>}
        <button type="submit" disabled={loading} className="primaryButton">
          {loading ? 'Saving...' : submitLabel ?? 'Save customer'}
        </button>
      </div>
    </form>
  );
}

export function AddCustomerModal({ onClose, onSuccess, customer }: AddCustomerModalProps) {
  return (
    <div className="modal-backdrop">
      <div className="card modal-card" style={{ width: 'min(520px, 100%)' }}>
        <span className="eyebrow">Someone you bill, shown as Bill to</span>
        <h2 style={{ margin: "0.2rem 0 1.25rem" }}>{customer ? "Edit customer" : "New customer"}</h2>
        <CustomerForm customer={customer} onSuccess={onSuccess} onCancel={onClose} />
      </div>
    </div>
  );
}
