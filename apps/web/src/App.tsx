import { useState, useEffect, useRef } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { invoicesApi, dashboardApi, customersApi, configureAuth, usersApi, chatApi, proposalTotalCents, type InvoiceProposal } from "./lib/api";
import {
  SignedIn,
  SignedOut,
  useClerk,
  useAuth,
} from "@clerk/clerk-react";

import { ViewInvoice } from "./ViewInvoice";
import type { InvoicePrefill } from "./CreateInvoice";
import { InvoiceHistory } from "./InvoiceHistory";
import { generateInvoicePDF } from "./lib/pdf";
import { RevenueAnalytics } from "./RevenueAnalytics";
import { 
  KPIWidget, 
  RecentInvoicesWidget, 
  RevenueTrendWidget, 
  WidgetType, 
  WIDGET_LABELS 
} from "./DashboardWidgets";

import { Sidebar } from './components/Sidebar';
import { Loader } from './components/Loader';
import { useFeedback } from "./components/Feedback";
import { CreateInvoice } from "./CreateInvoice";
import { Settings } from "./Settings";
import { Inbox } from "./Inbox";
import { Document } from "./Document";
import { RecurringInvoices } from "./RecurringInvoices";
import { Customers } from "./Customers";
import { Landing } from "./landing/Landing";
import { Onboarding } from "./Onboarding";
import { ChatMarkdown } from "./components/ChatMarkdown";
import { loadBusinesses } from "./lib/business";
import { onboardingStepsNeeded, type OnboardingStep } from "./lib/onboarding";
import {
  appendThinking,
  createMessageId,
  failPending,
  replacePending,
  setNotice,
  type ChatNotice,
} from "./lib/chatMessages";

export function shouldShowDashboardCustomization(view: string, selectedInvoiceId: string | null) {
  return view !== "view" || !selectedInvoiceId;
}

export function shouldShowFloatingChat(view: string) {
  return view !== "create" && view !== "edit";
}

export function App() {
  useEffect(() => {
    const storedTheme = localStorage.getItem("scalyTheme");
    if (storedTheme === "dark" || storedTheme === "light") {
      document.documentElement.setAttribute("data-theme", storedTheme);
    }
  }, []);

  return (
    <Routes>
      <Route
        path="/"
        element={
          <>
            <SignedIn>
              <Navigate to="/dashboard" replace />
            </SignedIn>
            <SignedOut>
              <Landing />
            </SignedOut>
          </>
        }
      />
      <Route
        path="/dashboard/*"
        element={
          <>
            <SignedIn>
              <Dashboard />
            </SignedIn>
            <SignedOut>
              <Navigate to="/" replace />
            </SignedOut>
          </>
        }
      />
      {/* Public on purpose: the manual is useful before you have an account,
          and it's the page you send someone when sharing a connect code. */}
      <Route path="/document" element={<Document />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function Dashboard() {
  const { getToken, isLoaded } = useAuth();
  const clerk = useClerk();
  const { showLoading, updateToast, showConfirm } = useFeedback();
  
  const [view, setView] = useState<"list" | "create" | "view" | "edit" | "analytics" | "recurring" | "history" | "customers" | "settings" | "inbox">("list");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [selectedInvoices, setSelectedInvoices] = useState<string[]>([]);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const storedTheme = localStorage.getItem("scalyTheme");
    return storedTheme === "dark" ? "dark" : "light";
  });
  const [dashboardLayout, setDashboardLayout] = useState<WidgetType[]>([
    "kpi_overdue", "kpi_outstanding", "kpi_paid", "kpi_due",
    "revenue_trend", "kpi_month_revenue", "kpi_transactions",
    "kpi_forecast_next", "recent_invoices"
  ]);
  
  const [invoices, setInvoices] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [dashboardKpisByType, setDashboardKpisByType] = useState<Record<string, any>>({});
  const [analyticsKpisByType, setAnalyticsKpisByType] = useState<Record<string, any>>({});
  // The monthly revenue series behind the Revenue Trend widget. Same payload the
  // analytics view uses, so the widget and that view can't disagree.
  const [revenueChart, setRevenueChart] = useState<{
    chartData: Array<{ month: string; revenue: number }>;
    maxChartRevenue: number;
  }>({ chartData: [], maxChartRevenue: 1 });
  const [userCurrency, setUserCurrency] = useState("USD");
  const [userName, setUserName] = useState("");
  const [inboxCount, setInboxCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [chatInput, setChatInput] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
    // True while the assistant is working on this reply; renders as thinking.
    pending?: boolean;
    // Outcome of an action on this message (created, deleted, failed). Shown in
    // the transcript rather than as a toast so it sits next to what it is about.
    notice?: ChatNotice;
    // Set while an AI-drafted invoice is awaiting the user's confirmation.
    proposal?: InvoiceProposal;
    resolved?: {
      businessId?: string;
      customerId?: string;
      matchedCustomerName?: string;
      matchedBusinessName?: string;
      fuzzy?: boolean;
    };
    // Set once an invoice actually exists.
    actions?: {
      invoiceId: string;
      invoiceNumber: string;
      customerName: string;
      title: string;
      totalCents: number;
      currency: string;
    };
  }>>([]);
  const [confirmingProposal, setConfirmingProposal] = useState<string | null>(null);
  // A chat draft on its way into the invoice editor.
  const [invoicePrefill, setInvoicePrefill] = useState<InvoicePrefill | null>(null);
  const [chatConversationId, setChatConversationId] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  // Setup the account still needs before it can invoice. Non-empty shows the
  // wizard; only set when empty so a reload mid-wizard cannot reset its step.
  const [onboardingSteps, setOnboardingSteps] = useState<OnboardingStep[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Must be the "convex" JWT template, not the default session token: the API
    // forwards this exact token to Convex, which verifies it against
    // convex/auth.config.ts (applicationID "convex" -> aud claim "convex").
    // Every Convex function derives the user from it, so no user id is ever sent
    // by the client.
    configureAuth(async () => await getToken({ template: "convex" }));
  }, [getToken]);

  useEffect(() => {
    if (isLoaded) {
      loadData();
    }
  }, [isLoaded]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("scalyTheme", theme);
  }, [theme]);

  useEffect(() => {
    if (!chatOpen) return;
    chatEndRef.current?.scrollIntoView({ block: "end" });
  }, [chatOpen, chatMessages]);

  const loadChatHistory = async (conversationId: string) => {
    try {
      const response = await chatApi.getHistory(conversationId);
      setChatMessages(response.messages || []);
      setChatConversationId(response.conversationId);
    } catch (err) {
      localStorage.removeItem("scalyChatConversationId");
      setChatConversationId(null);
      setChatMessages([]);
    }
  };

  useEffect(() => {
    if (!isLoaded) return;
    const storedConversationId = localStorage.getItem("scalyChatConversationId");
    if (storedConversationId) {
      loadChatHistory(storedConversationId);
    }
  }, [isLoaded]);

  const refreshInboxCount = async () => {
    try {
      const res = await invoicesApi.inboxCount();
      setInboxCount(res.count);
    } catch {
      // Count is decoration; never block the dashboard on it.
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const [invoicesRes, customersRes, metricsRes, analyticsRes, userRes, businessesRes] = await Promise.all([
        invoicesApi.list(),
        customersApi.list(),
        dashboardApi.getMetrics(),
        dashboardApi.getAnalytics(),
        usersApi.getMe(),
        loadBusinesses(),
      ]);
      
      setInvoices(invoicesRes.invoices || []);
      setCustomers(customersRes.customers || []);
      const steps = onboardingStepsNeeded({
        businesses: businessesRes.businesses,
        customers: customersRes.customers || [],
        invoices: invoicesRes.invoices || [],
      });
      setOnboardingSteps((prev) => (prev.length > 0 ? prev : steps));
      setDashboardKpisByType(metricsRes.kpisByType || {});
      setAnalyticsKpisByType(analyticsRes.analyticsKpisByType || {});
      setRevenueChart({
        chartData: analyticsRes.chartData || [],
        maxChartRevenue: analyticsRes.maxChartRevenue || 1,
      });
      setUserName(userRes.user?.name || "");
      refreshInboxCount();
      
      // Prioritize currency returned by metrics API as it represents the actual calculated values
      if (metricsRes.currency) {
        setUserCurrency(metricsRes.currency);
      } else if (userRes.user?.defaultCurrency) {
        setUserCurrency(userRes.user.defaultCurrency);
      }

      if (userRes.user?.dashboardLayout) {
        setDashboardLayout(userRes.user.dashboardLayout);
      }
      if (userRes.user?.theme === "light" || userRes.user?.theme === "dark") {
        setTheme(userRes.user.theme);
      }
    } catch (err: any) {
      console.error("Failed to load data:", err);
      setError(err.message || "Failed to load data");
    } finally {
      setLoading(false);
    }
  };

  const handleNewInvoice = () => {
    setSelectedInvoiceId(null);
    setInvoicePrefill(null);
    setView("create");
  };

  const handleChatSend = async () => {
    if (chatSending) return;
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    const newMessage = {
      id: createMessageId(),
      role: "user" as const,
      content: trimmed,
    };
    // The reply's slot is created now and shows the thinking indicator until
    // the response lands, so progress is visible in the transcript itself.
    const replyId = createMessageId();
    setChatMessages(prev => appendThinking([...prev, newMessage], replyId));
    setChatInput("");
    setChatOpen(true);
    setChatSending(true);
    try {
      const response = await chatApi.send({
        message: trimmed,
        conversationId: chatConversationId,
      });
      setChatMessages(prev => replacePending(prev, replyId, {
        role: "assistant" as const,
        content: response.message,
        proposal: response.proposal,
        resolved: response.resolved,
      }));
      setChatConversationId(response.conversationId);
      localStorage.setItem("scalyChatConversationId", response.conversationId);
    } catch (err: any) {
      setChatMessages(prev => failPending(prev, replyId, err?.message || "Unable to send message. Please try again."));
    } finally {
      setChatSending(false);
    }
  };

  /**
   * Opens the editor with everything the assistant extracted already in place,
   * instead of creating the invoice outright. The From/To sides come from the
   * ids the server resolved, so the two are never swapped.
   */
  const handleEditProposal = (
    proposal: InvoiceProposal,
    resolved?: { businessId?: string; customerId?: string }
  ) => {
    setInvoicePrefill({
      businessId: resolved?.businessId,
      customerId: resolved?.customerId,
      currency: proposal.currency,
      issueDate: proposal.issueDate,
      dueDate: proposal.dueDate,
      note: proposal.note,
      lineItems: proposal.lineItems,
    });
    setSelectedInvoiceId(null);
    setView("create");
    setChatOpen(false);
  };

  const handleConfirmProposal = async (
    messageId: string,
    proposal: InvoiceProposal,
    resolved?: { businessId?: string; customerId?: string }
  ) => {
    if (!chatConversationId || confirmingProposal) return;
    setConfirmingProposal(messageId);
    setChatMessages(prev => setNotice(prev, messageId, undefined));
    try {
      const response = await chatApi.confirmInvoice({
        conversationId: chatConversationId,
        proposal,
        // Bill exactly the row shown on the card, rather than re-matching here.
        resolved: resolved && {
          businessId: resolved.businessId,
          customerId: resolved.customerId,
        },
      });
      setChatMessages(prev =>
        prev.map(message =>
          message.id === messageId
            ? {
                ...message,
                proposal: undefined,
                content: response.message,
                actions: {
                  invoiceId: response.invoice.id,
                  invoiceNumber: response.invoice.invoiceNumber,
                  customerName: response.invoice.customerName,
                  title: proposal.lineItems[0]?.description ?? "",
                  totalCents: response.invoice.totalCents,
                  currency: response.invoice.currency,
                },
                notice: {
                  variant: "success" as const,
                  text: `Invoice ${response.invoice.invoiceNumber} created and ready.`,
                },
              }
            : message
        )
      );
      await loadData();
    } catch (err: any) {
      setChatMessages(prev => setNotice(prev, messageId, {
        variant: "error",
        text: `Could not create the invoice: ${err?.message || "please try again."}`,
      }));
    } finally {
      setConfirmingProposal(null);
    }
  };

  const handleDiscardProposal = (messageId: string) => {
    setChatMessages(prev =>
      prev.map(message =>
        message.id === messageId ? { ...message, proposal: undefined } : message
      )
    );
  };

  const handleChatDeleteInvoice = async (messageId: string, invoiceId: string, invoiceNumber: string) => {
    const confirmed = await showConfirm({
      title: "Delete invoice?",
      message: "This action cannot be undone.",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
      variant: "error",
    });
    if (!confirmed) return;
    setChatMessages(prev => setNotice(prev, messageId, { variant: "info", text: `Deleting ${invoiceNumber}...` }));
    try {
      await invoicesApi.delete(invoiceId);
      setChatMessages(prev =>
        prev.map(message =>
          message.id === messageId
            ? { ...message, actions: undefined, notice: { variant: "info" as const, text: `Invoice ${invoiceNumber} deleted.` } }
            : message
        )
      );
      await loadData();
    } catch (err: any) {
      setChatMessages(prev => setNotice(prev, messageId, {
        variant: "error",
        text: `Could not delete ${invoiceNumber}: ${err?.message || "please try again."}`,
      }));
    }
  };

  const handleViewInvoice = (id: string) => {
    setSelectedInvoiceId(id);
    setView("view");
  };

  const handleEditInvoice = (id: string) => {
    setSelectedInvoiceId(id);
    setView("edit");
  };

  const handleDownloadSelected = async () => {
    if (selectedInvoices.length === 0) return;
    const totalSelected = selectedInvoices.length;
    const toastId = showLoading({
      title: "Generating PDFs",
      message: `Preparing ${totalSelected} invoice${totalSelected === 1 ? "" : "s"}...`,
    });

    try {
      for (const id of selectedInvoices) {
        const response = await invoicesApi.get(id);
        if (response.invoice) {
          await generateInvoicePDF(response.invoice);
        }
      }
      setSelectedInvoices([]);
      updateToast(toastId, {
        variant: "success",
        title: "PDFs ready",
        message: `Generated ${totalSelected} invoice${totalSelected === 1 ? "" : "s"}.`,
        duration: 3500,
        persist: false,
      });
    } catch (err) {
      console.error("Failed to generate PDFs", err);
      updateToast(toastId, {
        variant: "error",
        title: "PDF generation failed",
        message: "Some PDFs could not be generated.",
        duration: 4500,
        persist: false,
      });
    }
  };

  const toggleSelection = (id: string) => {
    if (selectedInvoices.includes(id)) {
      setSelectedInvoices(selectedInvoices.filter(i => i !== id));
    } else {
      setSelectedInvoices([...selectedInvoices, id]);
    }
  };

  const toggleSelectAll = () => {
    if (selectedInvoices.length === invoices.length) {
      setSelectedInvoices([]);
    } else {
      setSelectedInvoices(invoices.map(i => i._id));
    }
  };

  const saveDashboardLayout = async (newLayout: WidgetType[]) => {
    setDashboardLayout(newLayout);
    try {
      await usersApi.updateSettings({ dashboardLayout: newLayout });
    } catch (err) {
      console.error("Failed to save dashboard layout:", err);
    }
  };

  const toggleWidget = (widget: WidgetType) => {
    if (dashboardLayout.includes(widget)) {
      saveDashboardLayout(dashboardLayout.filter(w => w !== widget));
    } else {
      saveDashboardLayout([...dashboardLayout, widget]);
    }
  };

  const formatCurrency = (cents: number, currency: string = "USD") => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency,
    }).format(cents / 100);
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  const todayDate = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const getKpiDisplayValue = (kpi: any) => {
    if (!kpi) return "";
    if (typeof kpi.valueCents === "number") {
      return formatCurrency(kpi.valueCents, userCurrency);
    }
    if (typeof kpi.valueCount === "number") {
      return kpi.valueCount.toLocaleString();
    }
    return kpi.valueText || "";
  };

  const isSplitView = view === "view" && selectedInvoiceId;
  const showDashboardCustomization = shouldShowDashboardCustomization(view, selectedInvoiceId);

  const renderContent = () => {
    if (loading && !invoices.length) {
      return <Loader label="Loading dashboard..." />;
    }

    if (error) {
      return (
        <div style={{ textAlign: "center", padding: "2rem" }}>
          <p style={{ color: "red" }}>Error: {error}</p>
          <button onClick={loadData} className="primaryButton" style={{ marginTop: "1rem" }}>
            Retry
          </button>
        </div>
      );
    }

    if (view === "create" || view === "edit") {
      return (
        <CreateInvoice 
          invoiceId={selectedInvoiceId || undefined}
          prefill={invoicePrefill || undefined}
          onCancel={() => {
            setView("list");
            setSelectedInvoiceId(null);
          }} 
          onSuccess={() => {
            setView("list");
            setSelectedInvoiceId(null);
            loadData();
          }}
          onView={(id) => {
            setView("view");
            setSelectedInvoiceId(id);
            loadData();
          }}
          onDeleteSuccess={() => {
            setView("list");
            setSelectedInvoiceId(null);
            loadData();
          }}
          onOpenAssistant={() => setChatOpen(true)}
        />
      );
    }
  
    if (view === "analytics") {
      return <RevenueAnalytics onBack={() => setView("list")} currency={userCurrency} />;
    }

    if (view === "recurring") {
      return <RecurringInvoices onBack={() => setView("list")} />;
    }

    if (view === "customers") {
      return <Customers />;
    }

    if (view === "history") {
      return <InvoiceHistory />;
    }

    if (view === "inbox") {
      return <Inbox onChanged={() => { refreshInboxCount(); loadData(); }} />;
    }

    if (view === "settings") {
      return <Settings onSaved={loadData} theme={theme} onThemeChange={setTheme} />;
    }

    // Default List/Dashboard View
    return (
      <>
        <header className="header">
          <div>
            <p className="header-subtitle">Overview · {todayDate}</p>
            <h1 className="header-title">{getGreeting()}, <em>{userName || "there"}</em></h1>
          </div>
          <div className="header-actions">
            {showDashboardCustomization && (
              <button onClick={() => setIsCustomizing(!isCustomizing)} className={isCustomizing ? "primaryButton" : "secondaryButton"}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                </svg>
                {isCustomizing ? "Done" : "Customize"}
              </button>
            )}
          </div>
        </header>

        {showDashboardCustomization && isCustomizing && (
          <div className="card widget-panel" style={{ marginBottom: '2rem' }}>
            <div className="card-header">
              <h3>Add/Remove Widgets</h3>
            </div>
            <div className="widget-toggle-group">
              {(Object.keys(WIDGET_LABELS) as WidgetType[]).map((type) => (
                <button 
                  key={type}
                  onClick={() => toggleWidget(type)}
                  className={`widget-toggle ${dashboardLayout.includes(type) ? "active" : ""}`}
                >
                  {WIDGET_LABELS[type]} {dashboardLayout.includes(type) ? '✓' : '+'}
                </button>
              ))}
            </div>
          </div>
        )}

        {isSplitView ? (
          <div className="split-view">
            <div className="split-panel" style={{ width: '450px' }}>
               <RecentInvoicesWidget 
                 invoices={invoices} 
                 customers={customers}
                 selectedInvoices={selectedInvoices}
                 toggleSelection={toggleSelection}
                 toggleSelectAll={toggleSelectAll}
                 onNewInvoice={handleNewInvoice}
                 onDownloadSelected={handleDownloadSelected}
                 onViewInvoice={handleViewInvoice}
                 onEditInvoice={handleEditInvoice}
                 userCurrency={userCurrency}
               />
            </div>
            <div className="split-panel" style={{ flex: 1 }}>
               <ViewInvoice 
                  invoiceId={selectedInvoiceId}
                  onBack={() => {
                    setView("list");
                    setSelectedInvoiceId(null);
                  }}
                  onEdit={(id) => {
                    setView("edit");
                    setSelectedInvoiceId(id);
                  }}
                  onDeleteSuccess={() => {
                    setView("list");
                    setSelectedInvoiceId(null);
                    loadData();
                  }}
                  onStatusChange={() => {
                    loadData();
                  }}
                  isSidePanel={true}
               />
            </div>
          </div>
        ) : (
          <div className="dashboard-grid">
            {dashboardLayout.map((widgetType) => {
              if (widgetType === 'kpi_outstanding') {
                 const kpi = dashboardKpisByType[widgetType];
                 if (!kpi) return null;
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget 
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone="warning"
                       icon={(
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-warning)' }}>
                           <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                         </svg>
                       )}
                     />
                   </div>
                 );
              }
              if (widgetType === 'kpi_overdue') {
                 const kpi = dashboardKpisByType[widgetType];
                 if (!kpi) return null;
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget 
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone="danger"
                       icon={(
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-error)' }}>
                           <circle cx="12" cy="12" r="10" />
                           <line x1="12" y1="8" x2="12" y2="12" />
                           <line x1="12" y1="16" x2="12.01" y2="16" />
                         </svg>
                       )}
                     />
                   </div>
                 );
              }
              if (widgetType === 'kpi_due') {
                 const kpi = dashboardKpisByType[widgetType];
                 if (!kpi) return null;
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget 
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone="info"
                       icon={(
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-info)' }}>
                           <circle cx="12" cy="12" r="9" />
                           <path d="M12 7v5l3 3" />
                         </svg>
                       )}
                     />
                   </div>
                 );
              }
              if (widgetType === 'kpi_paid') {
                 const kpi = dashboardKpisByType[widgetType];
                 if (!kpi) return null;
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget 
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone="success"
                       icon={(
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-success)' }}>
                           <polyline points="20 6 9 17 4 12" />
                         </svg>
                       )}
                       isClickable 
                       onClick={() => setView("analytics")} 
                     />
                   </div>
                 );
              }
              if (widgetType === 'kpi_month_revenue') {
                 const kpi = analyticsKpisByType[widgetType];
                 if (!kpi) return null;
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget 
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone="info"
                       icon={(
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--accent-blue)' }}>
                           <path d="M12 2v20" />
                           <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                         </svg>
                       )}
                     />
                   </div>
                 );
              }
              if (widgetType === 'kpi_transactions') {
                 const kpi = analyticsKpisByType[widgetType];
                 if (!kpi) return null;
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget 
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone="success"
                       icon={(
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-success)' }}>
                           <rect x="3" y="4" width="18" height="14" rx="2" />
                           <line x1="7" y1="8" x2="17" y2="8" />
                           <line x1="7" y1="12" x2="12" y2="12" />
                         </svg>
                       )}
                     />
                   </div>
                 );
              }
              if (widgetType === 'kpi_avg_transaction') {
                 const kpi = analyticsKpisByType[widgetType];
                 if (!kpi) return null;
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget 
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone="warning"
                       icon={(
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-warning)' }}>
                           <circle cx="12" cy="12" r="9" />
                           <path d="M8 12h8" />
                           <path d="M12 8v8" />
                         </svg>
                       )}
                     />
                   </div>
                 );
              }
              if (widgetType === 'kpi_forecast_next') {
                 const kpi = analyticsKpisByType[widgetType];
                 if (!kpi) return null;
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget 
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone="brand"
                       icon={(
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-purple)' }}>
                           <path d="M3 3v18h18" />
                           <path d="M7 14l4-4 4 4 5-6" />
                         </svg>
                       )}
                     />
                   </div>
                 );
              }
              if (widgetType === 'revenue_trend') {
                 return (
                   <div key={widgetType} className="col-span-2">
                     <RevenueTrendWidget
                       chartData={revenueChart.chartData}
                       maxRevenue={revenueChart.maxChartRevenue}
                       trend={analyticsKpisByType.kpi_month_revenue?.trend}
                       isClickable
                       onClick={() => setView("analytics")}
                     />
                   </div>
                 );
              }
              if (widgetType === 'recent_invoices') {
                 return (
                   <div key={widgetType} className="col-span-4" style={{ minHeight: '500px' }}>
                     <RecentInvoicesWidget 
                       invoices={invoices} 
                       customers={customers}
                       selectedInvoices={selectedInvoices}
                       toggleSelection={toggleSelection}
                       toggleSelectAll={toggleSelectAll}
                       onNewInvoice={handleNewInvoice}
                       onDownloadSelected={handleDownloadSelected}
                       onViewInvoice={handleViewInvoice}
                       onEditInvoice={handleEditInvoice}
                       userCurrency={userCurrency}
                     />
                   </div>
                 );
              }
              return null;
            })}
          </div>
        )}
      </>
    );
  };

  return (
    <div className="app-container">
      <Sidebar
        currentView={view}
        inboxCount={inboxCount}
        userName={userName}
        onSignOut={() => clerk.signOut({ redirectUrl: '/' })}
        onChangeView={(v) => {
          if (v === 'create') handleNewInvoice();
          else setView(v as any);
        }}
      />
      <main className="main-content">
      {renderContent()}
      </main>
      {!loading && !error && onboardingSteps.length > 0 && (
        <Onboarding
          steps={onboardingSteps}
          onComplete={() => {
            setOnboardingSteps([]);
            loadData();
          }}
        />
      )}
      {chatOpen && (
        <div className="chat-sheet-backdrop">
          <div className="card chat-sheet-card">
            <div className="chat-sheet-header">
              <div>
                <h3 className="chat-modal-title">Scaly Assistant</h3>
                <p className="chat-modal-subtitle">Ask anything about invoices, customers, or analytics.</p>
              </div>
              <button className="chat-close-button" type="button" onClick={() => setChatOpen(false)} aria-label="Close chat">
                ×
              </button>
            </div>
            <div className="chat-sheet-body">
              <div className="chat-sheet-main">
                <div className="chat-messages chat-messages-card">
                  {chatMessages.length === 0 ? (
                    <div className="empty-state"><p className="empty-state-body">Ask for an invoice in plain words — "Bill Meridian 12 hours at $95" — and Scaly drafts it for you to approve.</p></div>
                  ) : (
                    chatMessages.map(message => (
                      <div key={message.id} className={`chat-message chat-message-${message.role}`}>
                        <div className="chat-message-bubble">
                          {message.pending ? (
                            <div className="chat-thinking" role="status" aria-live="polite">
                              <span className="chat-thinking-dots" aria-hidden="true"><span /><span /><span /></span>
                              <span className="chat-thinking-label">Scaly is thinking</span>
                            </div>
                          ) : message.role === "assistant" ? (
                            message.content && <ChatMarkdown content={message.content} />
                          ) : (
                            <div className="chat-message-text">{message.content}</div>
                          )}
                          {message.proposal && (
                            <div className="mt-2 rounded-field border border-border bg-card p-3 text-sm text-foreground">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-warning">
                                  Draft — not yet created
                                </span>
                                <strong>
                                  {message.proposal.businessName
                                    ? `${message.proposal.businessName} → ${message.proposal.customerName}`
                                    : message.proposal.customerName}
                                </strong>
                              </div>
                              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                                {message.proposal.lineItems.map((item, index) => (
                                  <li key={index} className="flex justify-between gap-4">
                                    <span>
                                      {item.description}
                                      {item.quantity !== 1 ? ` × ${item.quantity}` : ""}
                                    </span>
                                    <span className="whitespace-nowrap">
                                      {formatCurrency(
                                        item.quantity * item.unitPriceCents,
                                        message.proposal!.currency
                                      )}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                              <div className="mt-2 flex justify-between border-t border-border pt-2">
                                <span>Total</span>
                                <strong>
                                  {formatCurrency(
                                    proposalTotalCents(message.proposal),
                                    message.proposal.currency
                                  )}
                                </strong>
                              </div>
                              {message.proposal.dueDate && (
                                <p className="mb-0 mt-1 text-xs text-muted-foreground">
                                  Due {message.proposal.dueDate}
                                </p>
                              )}
                              {/* A loose match is never silent — you see which
                                  existing record it landed on. */}
                              {message.resolved?.fuzzy && (
                                <p className="mb-0 mt-1 text-xs text-muted-foreground">
                                  Matched to{" "}
                                  {[
                                    message.resolved.matchedBusinessName,
                                    message.resolved.matchedCustomerName,
                                  ]
                                    .filter(Boolean)
                                    .join(" and ")}
                                </p>
                              )}
                              <div className="chat-message-actions">
                                <button
                                  className="primaryButton"
                                  type="button"
                                  disabled={confirmingProposal === message.id}
                                  onClick={() => handleConfirmProposal(message.id, message.proposal!, message.resolved)}
                                >
                                  {confirmingProposal === message.id ? "Creating..." : "Create invoice"}
                                </button>
                                <button
                                  className="secondaryButton"
                                  type="button"
                                  disabled={confirmingProposal === message.id}
                                  onClick={() => handleEditProposal(message.proposal!, message.resolved)}
                                >
                                  Open in editor
                                </button>
                                <button
                                  className="ghostButton"
                                  type="button"
                                  disabled={confirmingProposal === message.id}
                                  onClick={() => handleDiscardProposal(message.id)}
                                >
                                  Discard
                                </button>
                              </div>
                            </div>
                          )}
                          {message.actions && (
                            <div className="chat-message-actions">
                              <button
                                className="secondaryButton"
                                type="button"
                                onClick={() => handleViewInvoice(message.actions!.invoiceId)}
                              >
                                View
                              </button>
                              <button
                                className="secondaryButton"
                                type="button"
                                onClick={() => handleEditInvoice(message.actions!.invoiceId)}
                              >
                                Edit
                              </button>
                              <button
                                className="secondaryButton"
                                type="button"
                                onClick={() => handleChatDeleteInvoice(message.id, message.actions!.invoiceId, message.actions!.invoiceNumber)}
                                style={{ color: "var(--text-error)", borderColor: "var(--border-error)" }}
                              >
                                Delete
                              </button>
                            </div>
                          )}
                          {message.notice && (
                            <div className={`chat-notice chat-notice-${message.notice.variant}`} role="status">
                              {message.notice.variant === "success" ? (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                              ) : message.notice.variant === "error" ? (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
                              ) : (
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                              )}
                              <span>{message.notice.text}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>
                <div className="chat-modal-input chat-sheet-input">
                  <input
                    type="text"
                    value={chatInput}
                    placeholder="Type a message..."
                    disabled={chatSending}
                    onChange={(event) => setChatInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        handleChatSend();
                      }
                    }}
                  />
                  <button className="primaryButton" type="button" onClick={handleChatSend} disabled={chatSending}>
                    Send
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {shouldShowFloatingChat(view) && (
        <div className="floating-chat-dock">
          <div className="floating-chat-input">
            <input
              type="text"
              value={chatInput}
              placeholder="Chat with Scaly..."
              disabled={chatSending}
              onChange={(event) => setChatInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  handleChatSend();
                }
              }}
            />
            <button className="primaryButton" type="button" onClick={handleChatSend} disabled={chatSending}>
              Send
            </button>
          </div>
          <button className="secondaryButton" type="button" onClick={handleNewInvoice}>
            New Invoice
          </button>
        </div>
      )}
    </div>
  );
}
