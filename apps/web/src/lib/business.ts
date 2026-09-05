import { useEffect, useState } from "react";
import { businessesApi } from "./api";

/** A sender row from the `businesses` table. */
export interface Business {
  _id?: string;
  name?: string;
  address?: string;
  billingAddress?: string;
  shippingAddress?: string;
  shippingSameAsBilling?: boolean;
  email?: string;
  phone?: string;
  taxId?: string;
  message?: string;
  archived?: boolean;
}

// Memoised because the invoice form, the preview and the PDF all need the list
// and none of them owns the fetch. The in-flight promise is cached too, so
// components mounting in the same tick share one request.
let cached: { businesses: Business[]; defaultBusinessId: string | null } | null =
  null;
let inFlight: Promise<{
  businesses: Business[];
  defaultBusinessId: string | null;
}> | null = null;
let generation = 0;
let cacheOwner: string | null = null;

/** Called with the authenticated account before dashboard children can load. */
export function setBusinessCacheOwner(owner: string | null) {
  if (cacheOwner === owner) return;
  cacheOwner = owner;
  invalidateBusinesses();
}

export async function loadBusinesses() {
  if (cached) return cached;
  if (inFlight) return inFlight;
  const requestGeneration = generation;

  inFlight = businessesApi
    .list()
    .then((res) => {
      const result = {
        businesses: res.businesses ?? [],
        defaultBusinessId: res.defaultBusinessId ?? null,
      };
      if (requestGeneration === generation) cached = result;
      return result;
    })
    .catch(() => {
      // A failed fetch must not block generating an invoice — an issued invoice
      // carries its own From snapshot anyway.
      return { businesses: [], defaultBusinessId: null };
    })
    .finally(() => {
      if (requestGeneration === generation) inFlight = null;
    });

  return inFlight;
}

/** Call after any business create/update/archive so the next read is fresh. */
export function invalidateBusinesses() {
  generation++;
  cached = null;
  inFlight = null;
}

/** Back-compat alias: BusinessProfile and SettingsModal called this. */
export const invalidateBusinessProfile = invalidateBusinesses;

export function useBusinesses() {
  const [state, setState] = useState(cached);

  useEffect(() => {
    let active = true;
    let request = 0;
    const refresh = () => {
      const current = ++request;
      loadBusinesses().then((s) => {
        if (active && current === request) setState(s);
      });
    };
    const onMutation = (event: Event) => {
      const path = (event as CustomEvent<{ path?: string }>).detail?.path;
      if (path && /^\/api\/businesses(\/|$)/.test(path)) {
        invalidateBusinesses();
        refresh();
      }
    };
    const onFocus = () => {
      if (document.visibilityState !== "hidden") { invalidateBusinesses(); refresh(); }
    };
    refresh();
    window.addEventListener("scaly:data-changed", onMutation);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      active = false;
      window.removeEventListener("scaly:data-changed", onMutation);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  return state;
}

/**
 * The sender for an invoice, resolved snapshot-FIRST.
 *
 * All-or-nothing on purpose: mixing `invoice.fromEmail || business.email` would
 * print a sender that never existed and would silently rewrite historical PDFs
 * when the live profile changes.
 */
export function senderFor(
  invoice: any,
  fallback?: Business | null
): Business | null {
  // Keyed on the snapshot FIELDS, never on businessId: the invoice form's value
  // object carries businessId (it is the select's field name) but no from*, so
  // testing businessId made every draft look like a snapshot and froze the
  // preview on the placeholder.
  const hasSnapshot =
    invoice?.fromName ||
    invoice?.fromAddress ||
    invoice?.fromEmail ||
    invoice?.fromPhone ||
    invoice?.fromTaxId ||
    invoice?.fromMessage;

  if (hasSnapshot) {
    return {
      _id: invoice.businessId,
      name: invoice.fromName,
      address: invoice.fromAddress,
      email: invoice.fromEmail,
      phone: invoice.fromPhone,
      taxId: invoice.fromTaxId,
      message: invoice.fromMessage,
    };
  }
  return fallback ?? null;
}

/**
 * The From lines in print order. `message` stays separate so callers can render
 * it as its own paragraph below the identity block.
 */
export function businessLines(business: Business | null | undefined): {
  heading: string;
  lines: string[];
  message: string;
} {
  const b = business ?? {};
  const heading = (b.name ?? "").trim();
  const lines = [b.billingAddress ?? b.address, b.email, b.phone, b.taxId ? `Tax ID: ${b.taxId}` : ""]
    .map((l) => (l ?? "").trim())
    .filter(Boolean);

  return { heading, lines, message: (b.message ?? "").trim() };
}
