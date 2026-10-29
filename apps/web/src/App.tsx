import { useState, useEffect, useRef } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { invoicesApi, configureAuth, usersApi, chatApi, type InvoiceProposal, type RecurringProposal, type ChatConversationSummary } from "./lib/api";
import {
  SignedIn,
  SignedOut,
  useClerk,
  useAuth,
} from "@clerk/clerk-react";

import { ViewInvoice } from "./ViewInvoice";
import type { InvoicePrefill } from "./CreateInvoice";
import { InvoiceHistory } from "./InvoiceHistory";
import { ledgerTabFor } from "./lib/invoiceLedger";
import { generateInvoicePDF } from "./lib/pdf";
import { RevenueAnalytics } from "./RevenueAnalytics";
import { 
  KPIWidget, 
  RecentInvoicesWidget, 
  RevenueTrendWidget, 
  WidgetType, 
  WidgetPicker,
  DEFAULT_DASHBOARD_LAYOUT,
} from "./DashboardWidgets";

import { MobileShell, Sidebar } from './components/Sidebar';
import { useIsMobile } from './lib/mobileShell';
import { Loader } from './components/Loader';
import { useFeedback } from "./components/Feedback";
import { CreateInvoice } from "./CreateInvoice";
import { Settings } from "./Settings";
import { DeletedAccountScreen } from "./components/DeletedAccountScreen";
import { Document } from "./Document";
import { RecurringInvoices } from "./RecurringInvoices";
import { Customers } from "./Customers";
import { Landing } from "./landing/Landing";
import { Onboarding } from "./Onboarding";
import { ChatTranscript, type ChatMessage } from "./components/ChatTranscript";
import { ChatConversationList } from "./components/ChatConversationList";
import { DashboardHero, INVOICE_REUSE_OPTIONS } from "./DashboardHero";
import { ChatComposer } from "./components/ChatComposer";
import { readInvoiceAttachment, type InvoiceAttachment } from "./lib/invoiceAttachment";
import { dashboardSuggestions } from "./lib/dashboardSuggestions";
import { dashboardRoutePaths, legacyDashboardPath, useDashboardNavigation } from "./lib/dashboardNavigation";
import { useDashboardData } from "./lib/useDashboardData";
import { setBusinessCacheOwner } from "./lib/business";
import {
  activateNewConversation,
  beginChatSubmission,
  beginFreshChatSubmission,
  createMessageId,
  failPending,
  replacePending,
  setNotice,
} from "./lib/chatMessages";

export function shouldShowDashboardCustomization(view: string, selectedInvoiceId: string | null) {
  return view !== "view" || !selectedInvoiceId;
}

/** Kept as a layout contract: the retired dock must not return on any view. */
export function shouldShowFloatingChat(_view: string) {
  return false;
}


export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    const robots = document.querySelector('meta[name="robots"]');
    const path = pathname.replace(/\/+$/, "") || "/";
    robots?.setAttribute("content", path === "/" || path === "/document"
      ? "index, follow, max-image-preview:large"
      : "noindex, nofollow");
  }, [pathname]);
  const { userId } = useAuth();
  const [deletedAccountId, setDeletedAccountId] = useState<string | null>(null);
  const [identityDeletedFor, setIdentityDeletedFor] = useState<string | null>(null);
  useEffect(() => {
    const deleted = (event: Event) => {
      setDeletedAccountId(userId ?? null);
      if ((event as CustomEvent).detail?.identityDeleted) setIdentityDeletedFor(userId ?? null);
    };
    window.addEventListener("scaly:account-deleted", deleted);
    return () => window.removeEventListener("scaly:account-deleted", deleted);
  }, [userId]);
  useEffect(() => {
    const storedTheme = localStorage.getItem("scalyTheme");
    if (storedTheme === "dark" || storedTheme === "light") {
      document.documentElement.setAttribute("data-theme", storedTheme);
    }
  }, []);

  if (userId && deletedAccountId === userId) return <DeletedAccountScreen identityDeleted={identityDeletedFor === userId} />;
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
        element={
          <>
            <SignedIn>
              <Dashboard key={userId} />
            </SignedIn>
            <SignedOut>
              <Navigate to="/" replace />
            </SignedOut>
          </>
        }
      >
        {/* The shared workspace renders the selected page from the URL. */}
        {dashboardRoutePaths.map(path => <Route key={path} path={path} caseSensitive element={<></>} />)}
      </Route>
      <Route path="/dashboard/*" element={<LegacyDashboardRedirect />} />
      <Route path="/settings" element={<LegacyDashboardRedirect />} />
      {/* Public on purpose: the manual is useful before you have an account,
          and it's the page you send someone when sharing a connect code. */}
      <Route path="/document" element={<Document />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function LegacyDashboardRedirect() {
  const { pathname, search, hash, state } = useLocation();
  return <Navigate to={{ pathname: legacyDashboardPath(pathname), search, hash }} state={state} replace />;
}

function Dashboard() {
  const isMobile = useIsMobile();
  const { getToken, isLoaded, userId } = useAuth();
  const clerk = useClerk();
  const { showLoading, updateToast, showConfirm } = useFeedback();
  
  const { view, selectedInvoiceId, navigateTo: setView } = useDashboardNavigation();
  const [selectedInvoices, setSelectedInvoices] = useState<string[]>([]);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const storedTheme = localStorage.getItem("scalyTheme");
    return storedTheme === "dark" ? "dark" : "light";
  });
  const [dashboardLayout, setDashboardLayout] = useState<WidgetType[]>(DEFAULT_DASHBOARD_LAYOUT);
  const [analyticsMode, setAnalyticsMode] = useState<"received" | "paid">("received");
  
  const [chatInput, setChatInput] = useState("");
  const [chatAttachment, setChatAttachment] = useState<InvoiceAttachment | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [readingAttachment, setReadingAttachment] = useState(false);
  const [chatHistoryLoading, setChatHistoryLoading] = useState(false);
  const historyRequest = useRef(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatHistoryError, setChatHistoryError] = useState<string | null>(null);
  // Shared history for the dashboard and the editor's assistant.
  const [conversations, setConversations] = useState<ChatConversationSummary[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [creatingConversation, setCreatingConversation] = useState(false);
  const [confirmingProposal, setConfirmingProposal] = useState<string | null>(null);
  // A chat draft on its way into the invoice editor.
  const [invoicePrefill, setInvoicePrefill] = useState<InvoicePrefill | null>(null);
  const [chatConversationId, setChatConversationId] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);

  useEffect(() => {
    // Must be the "convex" JWT template, not the default session token: the API
    // forwards this exact token to Convex, which verifies it against
    // convex/auth.config.ts (applicationID "convex" -> aud claim "convex").
    // Every Convex function derives the user from it, so no user id is ever sent
    // by the client.
    configureAuth(async () => await getToken({ template: "convex" }));
    setBusinessCacheOwner(userId ?? null);
  }, [getToken, userId]);

  const { invoices, customers, dashboardKpisByType, analyticsKpisByType, paidKpisByType, revenueChart, spendingChart,
    userCurrency, userName, inboxCount, loading, error, onboardingSteps, setOnboardingSteps,
    loadData, user, reportingWarnings } = useDashboardData(isLoaded, userId);

  useEffect(() => {
    if (user?.dashboardLayout) setDashboardLayout(user.dashboardLayout);
    if (user?.theme === "light" || user?.theme === "dark") setTheme(user.theme);
  }, [user]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("scalyTheme", theme);
  }, [theme]);

  const loadChatHistory = async (conversationId: string) => {
    const request = ++historyRequest.current;
    setChatHistoryLoading(true);
    setChatConversationId(conversationId);
    setChatHistoryError(null);
    try {
      const response = await chatApi.getHistory(conversationId);
      if (request !== historyRequest.current) return;
      setChatMessages(response.messages || []);
      setChatConversationId(response.conversationId);
    } catch {
      if (request !== historyRequest.current) return;
      setChatMessages([]);
      setChatHistoryError("Could not load this conversation.");
    } finally {
      if (request === historyRequest.current) setChatHistoryLoading(false);
    }
  };

  const refreshConversations = async () => {
    setConversationsLoading(true);
    setConversationsError(null);
    try {
      const response = await chatApi.listConversations();
      setConversations(response.conversations || []);
    } catch (err) {
      setConversationsError(
        err instanceof Error ? err.message : "Could not load conversations."
      );
    } finally {
      setConversationsLoading(false);
    }
  };

  useEffect(() => {
    if (!isLoaded) return;
    refreshConversations();
  }, [chatOpen, isLoaded]);

  /** Switches the sheet to a past conversation and makes it the one that resumes on reload. */
  const handleSelectConversation = (conversationId: string) => {
    if (chatSending || creatingConversation || readingAttachment || chatHistoryLoading || confirmingProposal) return;
    setChatOpen(true);
    if (conversationId === chatConversationId && !chatHistoryError) return;
    setChatAttachment(null);
    setAttachmentError(null);
    setChatInput("");
    setConversationsError(null);
    localStorage.setItem("scalyChatConversationId", conversationId);
    setChatMessages([]);
    loadChatHistory(conversationId);
  };

  useEffect(() => {
    if (!isLoaded) return;
    const storedConversationId = localStorage.getItem("scalyChatConversationId");
    if (storedConversationId) {
      loadChatHistory(storedConversationId);
    }
  }, [isLoaded]);

  const handleNewInvoice = () => {
    setInvoicePrefill(null);
    setView("create");
  };

  const handleNewRecurring = () => {
    setInvoicePrefill({ recurring: true });
    setView("create");
  };

  const handleAttachInvoice = async (file: File) => {
    if (chatSending || creatingConversation || readingAttachment || chatHistoryLoading || confirmingProposal) return;
    setReadingAttachment(true);
    setAttachmentError(null);
    try {
      setChatAttachment(await readInvoiceAttachment(file));
    } catch (error) {
      setAttachmentError(error instanceof Error ? error.message : "Could not attach this invoice.");
    } finally {
      setReadingAttachment(false);
    }
  };

  const handleChatSend = async (text?: string, startFresh = false) => {
    if (chatSending || creatingConversation || readingAttachment || chatHistoryLoading || (!startFresh && chatHistoryError) || confirmingProposal) return;
    const draft = (text ?? chatInput).trim();
    const trimmed = draft || (chatAttachment ? "Analyze this invoice and help me choose what to reuse." : "");
    if (!trimmed) return;
    // The reply's slot is created now and shows the thinking indicator until
    // the response lands, so progress is visible in the transcript itself.
    const userMessageId = createMessageId();
    const replyId = createMessageId();
    const displayMessage = chatAttachment ? `[Invoice attached: ${chatAttachment.name}]\n${trimmed}` : trimmed;
    const submission = startFresh
      ? beginFreshChatSubmission(chatMessages, displayMessage, userMessageId, replyId)
      : beginChatSubmission(chatMessages, displayMessage, userMessageId, replyId);
    setChatMessages(submission.messages);
    if (startFresh) {
      setChatConversationId(null);
      localStorage.removeItem("scalyChatConversationId");
    }
    setChatInput("");
    setChatHistoryError(null);
    setChatOpen(true);
    setChatSending(true);
    try {
      const response = await chatApi.send({
        message: trimmed,
        conversationId: startFresh ? null : chatConversationId,
        attachment: chatAttachment ?? undefined,
      });
      setChatMessages(prev => replacePending(prev, replyId, {
        role: "assistant" as const,
        content: response.message,
        proposal: response.proposal,
        recurringProposal: response.recurringProposal,
        resolved: response.resolved,
        notice: response.historySaved === false ? { variant: "error", text: "This reply could not be saved to history. Keep this conversation open and copy any details you need." } : undefined,
      }));
      setChatConversationId(response.conversationId);
      setChatAttachment(null);
      setAttachmentError(null);
      localStorage.setItem("scalyChatConversationId", response.conversationId);
      refreshConversations();
    } catch (err: any) {
      setChatMessages(prev => failPending(prev, replyId, err?.message || "Unable to send message. Please try again."));
      setChatInput(draft);
    } finally {
      setChatSending(false);
    }
  };

  /** The dashboard starts a new conversation; follow-ups stay in the sheet. */
  const handleDashboardChatSend = (text?: string) => {
    void handleChatSend(text, true);
  };

  /** Creates and activates an empty conversation so it immediately exists in history. */
  const handleNewChat = async () => {
    if (chatSending || creatingConversation || readingAttachment || chatHistoryLoading || confirmingProposal) return;
    setChatOpen(true);
    setCreatingConversation(true);
    setConversationsError(null);
    setChatHistoryError(null);
    try {
      const response = await chatApi.createConversation();
      const next = activateNewConversation<ChatMessage>(
        response.conversation.conversationId
      );
      setChatMessages(next.messages);
      setChatInput(next.chatInput);
      setChatAttachment(null);
      setAttachmentError(null);
      setChatConversationId(next.conversationId);
      localStorage.setItem("scalyChatConversationId", next.conversationId);
      setConversations((previous) => [
        response.conversation,
        ...previous.filter(
          (conversation) => conversation.conversationId !== next.conversationId
        ),
      ]);
    } catch (err) {
      setConversationsError(
        err instanceof Error ? err.message : "Could not start a new conversation."
      );
    } finally {
      setCreatingConversation(false);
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
      taxCents: proposal.taxCents,
      discountCents: proposal.discountCents,
    });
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
        operationId: messageId,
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

  const handleConfirmRecurring = async (
    messageId: string,
    proposal: RecurringProposal,
    resolved?: { businessId?: string; customerId?: string }
  ) => {
    if (!chatConversationId || confirmingProposal) return;
    setConfirmingProposal(messageId);
    setChatMessages(prev => setNotice(prev, messageId, undefined));
    try {
      const response = await chatApi.confirmRecurring({
        operationId: messageId,
        conversationId: chatConversationId,
        proposal,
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
                recurringProposal: undefined,
                content: response.message,
                recurring: {
                  recurringId: response.recurring.id,
                  customerName: response.recurring.customerName,
                  interval: response.recurring.interval,
                },
                notice: {
                  variant: "success" as const,
                  text: `${response.recurring.customerName} will be invoiced ${response.recurring.interval}.`,
                },
              }
            : message
        )
      );
      await loadData();
    } catch (err: any) {
      setChatMessages(prev => setNotice(prev, messageId, {
        variant: "error",
        text: `Could not create the schedule: ${err?.message || "please try again."}`,
      }));
    } finally {
      setConfirmingProposal(null);
    }
  };

  const handleDiscardProposal = (messageId: string) => {
    setChatMessages(prev =>
      prev.map(message =>
        message.id === messageId ? { ...message, proposal: undefined, recurringProposal: undefined } : message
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
    setChatOpen(false);
    setView("view", id);
  };

  const handleEditInvoice = (id: string) => {
    setChatOpen(false);
    setInvoicePrefill(null);
    setView("edit", id);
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

  // Everything the transcript needs to act on a message in the assistant sheet.
  const transcriptHandlers = {
    formatCurrency,
    confirmingProposal,
    onConfirmProposal: handleConfirmProposal,
    onEditProposal: handleEditProposal,
    onDiscardProposal: handleDiscardProposal,
    onConfirmRecurring: handleConfirmRecurring,
    onViewRecurring: () => { setChatOpen(false); setView("recurring"); },
    onViewInvoice: handleViewInvoice,
    onEditInvoice: handleEditInvoice,
    onDeleteInvoice: handleChatDeleteInvoice,
  };

  const overdueKpi = dashboardKpisByType.kpi_overdue;
  const suggestions = dashboardSuggestions({
    hasOverdue: (overdueKpi?.valueCents ?? 0) > 0 || (overdueKpi?.valueCount ?? 0) > 0,
  });

  const renderContent = () => {
    if (loading && !invoices.length) {
      return <Loader label="Loading dashboard..." />;
    }

    if (error && !user) {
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
          key={view === "edit" ? selectedInvoiceId : "new"}
          invoiceId={selectedInvoiceId || undefined}
          prefill={view === "create" ? invoicePrefill || undefined : undefined}
          onCancel={() => {
            setView("list");
          }} 
          onSuccess={() => {
            setView("list");
            loadData();
          }}
          onView={(id) => {
            setView("view", id);
            loadData();
          }}
          onDeleteSuccess={() => {
            setView("list");
            loadData();
          }}
          onOpenAssistant={() => setChatOpen(true)}
        />
      );
    }
  
    if (view === "analytics") {
      return <RevenueAnalytics onBack={() => setView("list")} currency={userCurrency} initialMode={analyticsMode} />;
    }

    if (view === "recurring") {
      return <RecurringInvoices onBack={() => setView("list")} onCreate={handleNewRecurring} onOpenInvoice={(id) => setView("view", id)} />;
    }

    if (view === "customers") {
      return <Customers />;
    }

    // One page, two sides of the ledger. The view value stays "history" or
    // "inbox" so existing URLs and deep links keep resolving.
    if (view === "history" || view === "inbox") {
      const tab = ledgerTabFor(view);
      return (
        <InvoiceHistory
          tab={tab}
          selectedInvoiceId={selectedInvoiceId}
          onSelect={(id) => setView(tab.view, id)}
          onSelectTab={(next) => setView(next.view, null)}
          onNewInvoice={handleNewInvoice}
          onOpenInvoice={(id) => setView("view", id)}
          onEdit={handleEditInvoice}
          onChanged={loadData}
        />
      );
    }

    if (view === "settings") {
      return <Settings onSaved={loadData} theme={theme} onThemeChange={setTheme} />;
    }

    // Default List/Dashboard View
    return (
      <>
        {isSplitView ? (
          <header className="header">
            <div>
              <p className="header-subtitle">Overview · {todayDate}</p>
              <h1 className="header-title">{getGreeting()}, <em>{userName || "there"}</em></h1>
            </div>
          </header>
        ) : (
          <DashboardHero
            greeting={getGreeting()}
            userName={userName}
            todayDate={todayDate}
            value={chatInput}
            onChange={setChatInput}
            onSend={handleDashboardChatSend}
            sending={chatSending || creatingConversation || chatHistoryLoading || !!confirmingProposal}
            suggestions={suggestions}
            attachment={chatAttachment}
            onAttach={(file) => void handleAttachInvoice(file)}
            onRemoveAttachment={() => { setChatAttachment(null); setAttachmentError(null); }}
            attachmentError={attachmentError}
            readingAttachment={readingAttachment}
            onNewChat={() => void handleNewChat()}
            history={<ChatConversationList
              conversations={conversations}
              activeId={chatConversationId}
              onSelect={handleSelectConversation}
              loading={conversationsLoading}
              disabled={chatSending || creatingConversation || readingAttachment || chatHistoryLoading || !!confirmingProposal}
              error={conversationsError}
              onRetry={() => void refreshConversations()}
            />}
          />
        )}

        {showDashboardCustomization && (
          <div className="widgets-section-head">
            <div><span className="eyebrow">At a glance</span><h2 className="widgets-section-title">Your business, in view</h2></div>
            <div className="widgets-section-actions">
              <button onClick={() => setIsCustomizing(!isCustomizing)} className={isCustomizing ? "primaryButton" : "secondaryButton"}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                </svg>
                {isCustomizing ? "Done" : "Customize"}
              </button>
              {!isCustomizing && (
                <button onClick={handleNewInvoice} className="primaryButton">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  New invoice
                </button>
              )}
            </div>
          </div>
        )}

        {showDashboardCustomization && isCustomizing && (
          <div className="card widget-panel" style={{ marginBottom: '2rem' }}>
            <div className="card-header">
              <div><span className="eyebrow">Dashboard view</span><h3>Choose your widgets</h3></div>
            </div>
            <WidgetPicker selected={dashboardLayout} onToggle={toggleWidget} />
          </div>
        )}

        {isSplitView ? (
          <div className="split-view">
            <div className="split-panel split-panel--list">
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
                  }}
                  onEdit={(id) => {
                    handleEditInvoice(id);
                  }}
                  onDeleteSuccess={() => {
                    setView("list");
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
                       onClick={() => { setAnalyticsMode("received"); setView("analytics"); }}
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
              if (widgetType === 'kpi_month_paid' || widgetType === 'kpi_payments_made' || widgetType === 'kpi_avg_payment_made') {
                 const kpi = paidKpisByType[widgetType];
                 if (!kpi) return null;
                 const tone = widgetType === 'kpi_month_paid' ? 'warning' : widgetType === 'kpi_payments_made' ? 'info' : 'brand';
                 return (
                   <div key={widgetType} className="col-span-1">
                     <KPIWidget
                       label={kpi.label}
                       value={getKpiDisplayValue(kpi)}
                       trend={kpi.trend}
                       tone={tone}
                       icon={(
                         <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--terracotta)' }}>
                           <path d="M7 7h10v10" /><path d="M7 17 17 7" />
                         </svg>
                       )}
                       isClickable
                       onClick={() => { setAnalyticsMode("paid"); setView("analytics"); }}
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
                       onClick={() => { setAnalyticsMode("received"); setView("analytics"); }}
                     />
                   </div>
                 );
              }
              if (widgetType === 'spending_trend') {
                 return (
                   <div key={widgetType} className="col-span-2">
                     <RevenueTrendWidget
                       title="Payment trend"
                       emptyLabel="No payments made yet"
                       chartData={spendingChart.chartData}
                       maxRevenue={spendingChart.maxChartRevenue}
                       trend={paidKpisByType.kpi_month_paid?.trend}
                       tone="paid"
                       isClickable
                       onClick={() => { setAnalyticsMode("paid"); setView("analytics"); }}
                     />
                   </div>
                 );
              }
              if (widgetType === 'recent_invoices') {
                 return (
                   <div key={widgetType} className="col-span-4" style={{ minHeight: 'clamp(320px, 55vh, 500px)' }}>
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
      {isMobile ? <MobileShell
        currentView={view}
        inboxCount={inboxCount}
        userName={userName}
        onSignOut={() => clerk.signOut({ redirectUrl: '/' })}
        onChangeView={(v) => {
          if (v === 'create') handleNewInvoice();
          else {
            if (v === 'analytics') setAnalyticsMode("received");
            setView(v as any);
          }
        }}
      /> : <Sidebar
        currentView={view}
        inboxCount={inboxCount}
        userName={userName}
        onSignOut={() => clerk.signOut({ redirectUrl: '/' })}
        onChangeView={(v) => {
          if (v === 'create') handleNewInvoice();
          else {
            if (v === 'analytics') setAnalyticsMode("received");
            setView(v as any);
          }
        }}
      />}
      <main className={`main-content${view === "list" ? " main-content--chat-dashboard" : ""}`}>
      {error && user && <div role="alert" style={{ margin: "1rem" }}>Dashboard refresh failed: {error} <button className="secondaryButton" onClick={loadData}>Retry</button></div>}
      {view !== "analytics" && reportingWarnings.length > 0 && (
        <div role="status" className="card" style={{ margin: "1rem", padding: "1rem" }}>
          <strong>Reporting is incomplete</strong>
          {reportingWarnings.map(warning => <p key={warning}>{warning}</p>)}
        </div>
      )}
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
              <div className="chat-sheet-header-actions">
                <button className="secondaryButton" type="button" onClick={() => void handleNewChat()} disabled={chatSending || creatingConversation || readingAttachment || chatHistoryLoading || !!confirmingProposal}>
                  {creatingConversation ? "Starting…" : "New chat"}
                </button>
                <button className="chat-close-button" type="button" onClick={() => setChatOpen(false)} aria-label="Close chat">
                  ×
                </button>
              </div>
            </div>
            <div className="chat-sheet-body">
              <aside className="chat-sheet-side">
                <ChatConversationList
                  conversations={conversations}
                  activeId={chatConversationId}
                  onSelect={handleSelectConversation}
                  loading={conversationsLoading}
                  disabled={chatSending || creatingConversation || readingAttachment || chatHistoryLoading || !!confirmingProposal}
                  error={conversationsError}
                  onRetry={() => void refreshConversations()}
                />
              </aside>
              <div className="chat-sheet-main">
                <ChatTranscript
                  className="chat-messages-card"
                  messages={chatMessages}
                  emptyState={chatHistoryLoading ? <p className="dashboard-chat-loading" role="status">Loading your conversation…</p> : <div className="empty-state"><p className="empty-state-body">Attach an invoice or ask in plain words — "Bill Meridian 12 hours at $95" — and Scaly helps you review the details.</p></div>}
                  loadError={chatHistoryError}
                  onRetryLoad={chatConversationId ? () => void loadChatHistory(chatConversationId) : undefined}
                  {...transcriptHandlers}
                />
                {chatMessages.some((message) => message.role === "user" && message.content.startsWith("[Invoice attached:")) && chatMessages[chatMessages.length - 1]?.role === "assistant" && !!chatMessages[chatMessages.length - 1]?.content && !chatSending && (
                  <div className="chat-sheet-reuse-options" aria-label="Ways to use this invoice">
                    {INVOICE_REUSE_OPTIONS.map(({ id, icon: Icon, title, prompt }) => (
                      <button key={id} className="hero-chip" type="button" onClick={() => void handleChatSend(prompt)} disabled={creatingConversation || readingAttachment || chatHistoryLoading || !!chatHistoryError || !!confirmingProposal}>
                        <Icon size={15} aria-hidden="true" />{title}
                      </button>
                    ))}
                  </div>
                )}
                <div className="hero-chat-card chat-sheet-input">
                  <ChatComposer
                    value={chatInput}
                    placeholder="Ask a follow-up, or attach an invoice…"
                    disabled={chatSending || creatingConversation || chatHistoryLoading || !!chatHistoryError || !!confirmingProposal}
                    onChange={setChatInput}
                    onSend={() => void handleChatSend()}
                    attachment={chatAttachment}
                    onAttach={(file) => void handleAttachInvoice(file)}
                    onRemoveAttachment={() => { setChatAttachment(null); setAttachmentError(null); }}
                    attachmentError={attachmentError}
                    readingAttachment={readingAttachment}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
