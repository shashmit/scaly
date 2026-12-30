import type { ClientGroup } from "./invoiceGroups";
import { configureErrorReporting } from "./errorReporting";
import type { Business, Customer, DashboardKpis, Invoice, InvoiceEvent, InvoiceRow, Payment, PaymentReport, RecurringSchedule, RevenueAnalytics, User } from "./types";

export const resolveApiBaseUrl = (
  configuredUrl: string | undefined,
  isDevelopment: boolean
) => isDevelopment ? "" : configuredUrl ?? "";

const API_URL = resolveApiBaseUrl(
  import.meta.env.VITE_API_URL,
  import.meta.env.DEV
);

// Auth configuration
let getAuthToken: () => Promise<string | null> = async () => null;

export const configureAuth = (
  tokenGetter: () => Promise<string | null>
) => {
  getAuthToken = tokenGetter;
  // Browser errors are reported with the same identity as API calls.
  configureErrorReporting(tokenGetter);
};

interface ApiResponse<T> {
  data?: T;
  error?: string;
  message?: string;
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const tokenGetter = getAuthToken;
  const token = await tokenGetter();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...options.headers as any,
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: "Request failed" }));
    if (response.status === 403 && error.details?.code === "ACCOUNT_DELETED" && tokenGetter === getAuthToken && typeof window !== "undefined") {
      window.dispatchEvent(new Event("scaly:account-deleted"));
    }
    // Don't throw for 400-500 if we want to handle it in UI, but current logic expects throw.
    // However, user requested not to throw on backend. 
    // Backend now returns { error: ... } for some endpoints.
    // If status is not OK, we still throw here to let UI catch block handle it?
    // User said "backend throwing error... not throw a error on the backend".
    // So backend returns 200 with error field.
    // But if backend actually crashes/timeouts, we get 500.
    
    // If the response is not OK, it's a network/server level error.
    throw new Error(error.error || `HTTP ${response.status}`);
  }

  const data = await response.json();
  if (data && data.error) {
    // If backend returned a logical error structure
    throw new Error(data.error);
  }

  if (options.method && options.method !== "GET" && (/^\/api\/(invoices|payments|recurring|customers|businesses|connections)(\/|$)/.test(endpoint) || endpoint === "/api/ai/invoice/confirm") && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("scaly:data-changed", { detail: { path: endpoint } }));
  }

  if (options.method === "DELETE" && endpoint === "/api/users/me" && tokenGetter === getAuthToken && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("scaly:account-deleted", { detail: { identityDeleted: true } }));
  }
  return data;
}

export const mcpKeyApi = {
  status: () => apiRequest<{ active: boolean }>("/api/mcp-key"),
  rotate: () => apiRequest<{ key: string }>("/api/mcp-key", { method: "PUT" }),
  revoke: () => apiRequest<{ active: false }>("/api/mcp-key", { method: "DELETE" }),
};

const createQueryString = (params?: Record<string, string | number | boolean | null | undefined>) => {
  if (!params) return "";
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== "");
  const query = new URLSearchParams(entries as Array<[string, string]>).toString();
  return query ? `?${query}` : "";
};

// Customer API
export const businessesApi = {
  list: (options?: { includeArchived?: boolean }) =>
    apiRequest<{ businesses: Business[]; defaultBusinessId: string | null }>(
      `/api/businesses${options?.includeArchived ? "?includeArchived=true" : ""}`
    ),
  create: (data: any) =>
    apiRequest<{ businessId: string }>("/api/businesses", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  regenerateCode: (id: string) =>
    apiRequest<{ connectCode: string }>(`/api/businesses/${id}/code/regenerate`, { method: "POST" }),
  update: (id: string, data: any) =>
    apiRequest(`/api/businesses/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  setDefault: (id: string) =>
    apiRequest(`/api/businesses/${id}/default`, { method: "POST" }),
  archive: (id: string, archived = true) =>
    apiRequest(`/api/businesses/${id}/archive`, {
      method: "POST",
      body: JSON.stringify({ archived }),
    }),
  delete: (id: string) =>
    apiRequest(`/api/businesses/${id}`, { method: "DELETE" }),
};

export const customersApi = {
  list: (search?: string) => apiRequest<{ customers: Customer[] }>(`/api/customers${search ? `?search=${encodeURIComponent(search)}` : ""}`),
  get: (id: string) => apiRequest<{ customer: Customer }>(`/api/customers/${id}`),
  create: (data: any) => apiRequest("/api/customers", {
    method: "POST",
    body: JSON.stringify(data),
  }),
  update: (id: string, data: any) => apiRequest(`/api/customers/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  }),
  delete: (id: string) => apiRequest(`/api/customers/${id}`, {
    method: "DELETE",
  }),
};

// Invoice API
export const invoicesApi = {
  list: (params?: { status?: string; customerId?: string }) => {
    const query = createQueryString(params);
    return apiRequest<{ invoices: InvoiceRow[] }>(`/api/invoices${query}`);
  },
  listHistory: (params?: { status?: string; customerId?: string; cursor?: string | null; limit?: number }) => {
    const query = createQueryString(params as Record<string, string | number | null | undefined>);
    return apiRequest<{ invoices: InvoiceRow[]; cursor?: string; isDone: boolean }>(`/api/invoices/history${query}`);
  },
  listCustomerTotals: () =>
    apiRequest<{ currency: string; customers: ClientGroup[]; warnings: string[] }>("/api/invoices/history/customers"),
  get: (id: string) => apiRequest<{ invoice: Invoice }>(`/api/invoices/${id}`),
  revise: (id: string) => apiRequest<{ invoiceId: string }>(`/api/invoices/${id}/revise`, { method: "POST" }),
  create: (data: any) => apiRequest("/api/invoices", {
    method: "POST",
    body: JSON.stringify(data),
  }),
  update: (id: string, data: any) => apiRequest(`/api/invoices/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  }),
  send: (id: string) =>
    apiRequest<{ sentAt: string; recipientBusinessName: string }>(`/api/invoices/${id}/send`, { method: "POST" }),
  inbox: (params?: { cursor?: string | null; limit?: number }) => {
    const query = createQueryString(params as Record<string, string | number | null | undefined>);
    return apiRequest<{ invoices: InvoiceRow[]; cursor?: string; isDone: boolean }>(`/api/invoices/inbox${query}`);
  },
  inboxCount: () => apiRequest<{ count: number }>("/api/invoices/inbox/count"),
  getReceived: (id: string) => apiRequest<{ invoice: Invoice }>(`/api/invoices/inbox/${id}`),
  updateStatus: (id: string, status: string) => apiRequest(`/api/invoices/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  }),
  delete: (id: string) => apiRequest(`/api/invoices/${id}`, {
    method: "DELETE",
  }),
};

// Recurring Invoice API
export const recurringApi = {
  list: () => apiRequest<{ recurring: RecurringSchedule[] }>("/api/recurring"),
  create: (data: any) => apiRequest("/api/recurring", {
    method: "POST",
    body: JSON.stringify(data),
  }),
  update: (id: string, data: any) => apiRequest(`/api/recurring/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  }),
  delete: (id: string) => apiRequest(`/api/recurring/${id}`, {
    method: "DELETE",
  }),
  generate: (id: string) => apiRequest<{ invoiceId: string; issueDate: string }>(`/api/recurring/${id}/generate`, {
    method: "POST",
  }),
};

// Payment API
export const paymentsApi = {
  listByInvoice: (invoiceId: string) => 
    apiRequest<{ payments: Payment[]; reports: PaymentReport[]; balance: { cashCents: number; withheldCents: number; remainingCents: number; unverifiedCents?: number }; events: InvoiceEvent[] }>(`/api/payments/invoice/${invoiceId}`),
  record: (data: any) => apiRequest("/api/payments", {
    method: "POST",
    body: JSON.stringify(data),
  }),
  report: (data: any) => apiRequest("/api/payments/report", { method: "POST", body: JSON.stringify(data) }),
  pendingReports: () => apiRequest<{ reports: PendingPaymentReport[] }>("/api/payments/reports/pending"),
  confirmReport: (id: string, operationId: string) => apiRequest(`/api/payments/reports/${id}/confirm`, { method: "POST", body: JSON.stringify({ operationId }) }),
  rejectReport: (id: string, operationId: string) => apiRequest(`/api/payments/reports/${id}/reject`, { method: "POST", body: JSON.stringify({ operationId }) }),
};

// Connections between businesses (share a code, invoice each other in-app).
export const connectionsApi = {
  connect: (code: string, businessId?: string) =>
    apiRequest<{ connectionId: string; customerId: string; businessName: string; alreadyConnected: boolean }>(
      "/api/connections",
      { method: "POST", body: JSON.stringify({ code, businessId }) }
    ),
  list: () =>
    apiRequest<{
      connections: Array<{
        connectionId: string;
        status: "active" | "revoked";
        myBusinessId: string;
        myBusinessName: string;
        otherBusinessId: string;
        otherBusinessName: string;
        myCustomerId: string;
      }>;
    }>("/api/connections"),
  revoke: (id: string) => apiRequest(`/api/connections/${id}`, { method: "DELETE" }),
};

// Dashboard API
export const dashboardApi = {
  getMetrics: () => apiRequest<DashboardKpis>("/api/dashboard/metrics"),
  getAnalytics: () => apiRequest<RevenueAnalytics>("/api/dashboard/analytics"),
};

// Users API
export interface UserProfile {
  name: string;
  email: string;
  firstName?: string;
  lastName?: string;
}
export const usersApi = {
  syncProfile: () => apiRequest<{ user: UserProfile }>("/api/users/me/profile/sync", { method: "POST", body: "{}" }),
  updateProfile: (changes: { firstName: string; lastName: string }) => apiRequest<{ user: UserProfile }>("/api/users/me/profile", { method: "PATCH", body: JSON.stringify(changes) }),
  deleteAccount: (confirmation: string) => apiRequest<{ deletedAt: string }>("/api/users/me", { method: "DELETE", body: JSON.stringify({ confirmation }) }),
  getMe: () => apiRequest<{ user: User }>("/api/users/me"),
  updateSettings: (data: any) => apiRequest("/api/users/me/settings", {
    method: "PATCH",
    body: JSON.stringify(data),
  }),
};

// Mirrors invoiceProposalSchema in apps/api/src/lib/ai/schemas.ts. The server
// re-validates on confirm, so this type is for editor support, not trust.
export interface InvoiceProposalLineItem {
  description: string;
  quantity: number;
  unitPriceCents: number;
}

export interface InvoiceProposal {
  /** The sender, when the user named one. Omitted means the account default. */
  businessName?: string;
  customerName: string;
  currency: string;
  issueDate?: string;
  dueDate?: string;
  lineItems: InvoiceProposalLineItem[];
  taxCents?: number;
  discountCents?: number;
  note?: string;
}

export type RecurringInterval = "weekly" | "monthly" | "quarterly" | "biannually" | "yearly";

/** Mirrors recurringProposalSchema: an invoice proposal without dates, plus a cadence. */
export interface RecurringProposal extends Omit<InvoiceProposal, "issueDate" | "dueDate"> {
  interval: RecurringInterval;
  /** First issue date. Omitted means today. */
  startDate?: string;
}

export const proposalTotalCents = (proposal: Pick<InvoiceProposal, "lineItems" | "taxCents" | "discountCents">) => {
  return calculateInvoice(proposal).totalCents;
};

export const chatApi = {
  createConversation: () =>
    apiRequest<{ conversation: ChatConversationSummary }>("/api/ai/chats", {
      method: "POST",
    }),
  // One call per message. The assistant decides via tool calling whether this is
  // a data question or an invoice request, and returns a proposal when it drafts
  // one. Nothing is written until confirmInvoice is called.
  send: (data: { message: string; conversationId?: string | null; attachment?: import("../../../../shared/invoiceAttachment").InvoiceAttachment }) =>
    apiRequest<{
      conversationId: string;
      message: string;
      historySaved?: boolean;
      proposal?: InvoiceProposal;
      /** Set instead of `proposal` when the assistant drafted a repeating schedule. */
      recurringProposal?: RecurringProposal;
      /** Names resolved to ids server-side, so the editor can prefill directly. */
      resolved?: {
        businessId?: string;
        customerId?: string;
        /** Set when the match was not exact, so the UI can say what it picked. */
        matchedCustomerName?: string;
        matchedBusinessName?: string;
        fuzzy?: boolean;
      };
    }>("/api/ai/chat", {
      method: "POST",
      body: JSON.stringify({
        message: data.message,
        conversationId: data.conversationId ?? undefined,
        attachment: data.attachment,
      }),
    }),
  confirmInvoice: (data: {
    operationId: string;
    conversationId: string;
    proposal: InvoiceProposal;
    /** The ids shown on the draft card, so the invoice matches what was reviewed. */
    resolved?: { businessId?: string; customerId?: string };
  }) =>
    apiRequest<{
      conversationId: string;
      message: string;
      invoice: {
        id: string;
        invoiceNumber: string;
        customerName: string;
        totalCents: number;
        currency: string;
      };
    }>("/api/ai/invoice/confirm", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  confirmRecurring: (data: {
    operationId: string;
    conversationId: string;
    proposal: RecurringProposal;
    resolved?: { businessId?: string; customerId?: string };
  }) =>
    apiRequest<{
      conversationId: string;
      message: string;
      recurring: {
        id: string;
        firstInvoiceId?: string;
        customerName: string;
        interval: RecurringInterval;
        totalCents: number;
        currency: string;
      };
    }>("/api/ai/recurring/confirm", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  getHistory: (conversationId: string) =>
    apiRequest<{ conversationId: string; messages: Array<{ id: string; role: "user" | "assistant"; content: string }> }>(
      `/api/ai/chat/${conversationId}`
    ),
  /** Every past conversation, newest first, titled by its opening message. */
  listConversations: () =>
    apiRequest<{ conversations: ChatConversationSummary[] }>("/api/ai/chats"),
};

export interface ChatConversationSummary {
  conversationId: string;
  title: string;
  /** Epoch millis of the most recent turn. */
  lastAt: number;
  messageCount: number;
}
import type { PendingPaymentReport } from "../components/PendingPaymentReports";
import { calculateInvoice } from "../../../../convex/lib/finance";
