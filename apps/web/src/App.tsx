import { useState, useEffect, useRef } from "react";
import { invoicesApi, configureAuth, usersApi, chatApi, type InvoiceProposal, type RecurringProposal, type ChatConversationSummary } from "./lib/api";
import { useClerk, useAuth } from "@clerk/clerk-react";

import { ViewInvoice } from "./ViewInvoice";
import type { InvoicePrefill } from "./CreateInvoice";
import { InvoiceHistory } from "./InvoiceHistory";
import { ledgerTabFor } from "./lib/invoiceLedger";
import { Notice } from "./components/Notice";
import { generateInvoicePDF } from "./lib/pdf";
import { RevenueAnalytics } from "./RevenueAnalytics";
import {
  KPIWidget,
  RecentInvoicesWidget,
  RevenueTrendWidget,
  WidgetType,
  WidgetPicker,
  DEFAULT_DASHBOARD_LAYOUT,
  KPI_WIDGETS,
  WIDGET_LABELS,
  toDashboardLayout,
  RECENT_LIMIT,
} from "./DashboardWidgets";

import { MobileShell, Sidebar } from './components/Sidebar';
import { useIsMobile } from './lib/mobileShell';
import { Loader } from './components/Loader';
import { useFeedback } from "./components/Feedback";
import { CreateInvoice } from "./CreateInvoice";
import { Settings } from "./Settings";
import { Document } from "./Document";
import { RecurringInvoices } from "./RecurringInvoices";
import { Customers } from "./Customers";
import { Onboarding } from "./Onboarding";
import { ChatTranscript, type ChatMessage } from "./components/ChatTranscript";
import { ChatConversationList } from "./components/ChatConversationList";
import { DashboardHero, INVOICE_REUSE_OPTIONS } from "./DashboardHero";
import { ChatComposer } from "./components/ChatComposer";
import { readInvoiceAttachment, type InvoiceAttachment } from "./lib/invoiceAttachment";
import { dashboardSuggestions } from "./lib/dashboardSuggestions";
import { useDashboardNavigation } from "./lib/dashboardNavigation";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useDashboardData } from "./lib/useDashboardData";
import { formatMoney } from "./lib/format";
import type { Kpi } from "./lib/types";
import { LayoutGrid, Plus, X } from "lucide-react";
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


export function Dashboard() {
  const isMobile = useIsMobile();
  const { getToken, isLoaded, userId } = useAuth();
  const clerk = useClerk();
  const { showLoading, updateToast, showConfirm } = useFeedback();
  
  const { view, selectedInvoiceId, navigateTo: setView, navigateToHistory, goBack } = useDashboardNavigation();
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
  // Remounts an editor that is already open, which reads its draft only once.
  const [prefillVersion, setPrefillVersion] = useState(0);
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
    if (user?.dashboardLayout) setDashboardLayout(toDashboardLayout(user.dashboardLayout));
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
    setPrefillVersion(version => version + 1);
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
    // An invoice deleted since it was ticked is no longer there to download.
    const available = selectedInvoices.filter(id => invoices.some(invoice => invoice._id === id));
    if (available.length === 0) { setSelectedInvoices([]); return; }
    const totalSelected = available.length;
    const toastId = showLoading({
      title: "Generating PDFs",
      message: `Preparing ${totalSelected} invoice${totalSelected === 1 ? "" : "s"}...`,
    });

    try {
      for (const id of available) {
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
    // Only the rows on screen: selecting invoices nobody can see would then
    // download up to a hundred PDFs.
    const shown = invoices.slice(0, RECENT_LIMIT).map(i => i._id);
    setSelectedInvoices(shown.every(id => selectedInvoices.includes(id)) ? [] : shown);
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

  const formatCurrency = (cents: number, currency: string = "USD") => formatMoney(cents, currency);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  const todayDate = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const getKpiDisplayValue = (kpi: Kpi | undefined) => {
    if (!kpi) return "";
    if (typeof kpi.valueCents === "number") {
      return formatCurrency(kpi.valueCents, userCurrency);
    }
    if (typeof kpi.valueCount === "number") {
      return kpi.valueCount.toLocaleString();
    }
    return kpi.valueText || "";
  };

  const isInvoiceOpen = view === "view" && Boolean(selectedInvoiceId);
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
        <div className="page page-padded page-content">
          <Notice tone="error" title="The dashboard could not load" action={<button onClick={() => window.location.reload()} className="secondaryButton">Retry</button>}>
            {error}
          </Notice>
        </div>
      );
    }

    // An invoice opened from anywhere (dashboard, chat, a schedule, a payment
    // report) gets the same workspace as one opened from the Invoices list:
    // the document in one column, payments and activity beside it.
    if (isInvoiceOpen && selectedInvoiceId) {
      return (
        <div className="page page-padded page-content inbox-page inbox-detail-page">
          <ViewInvoice
            key={selectedInvoiceId}
            invoiceId={selectedInvoiceId}
            isSidePanel
            paymentsAside
            onBack={() => goBack("history")}
            onOpenList={() => setView("history")}
            onEdit={handleEditInvoice}
            onDeleteSuccess={() => {
              setView("history");
              loadData();
            }}
            onStatusChange={() => {
              loadData();
            }}
          />
        </div>
      );
    }

    if (view === "create" || view === "edit") {
      return (
        <CreateInvoice 
          key={view === "edit" ? selectedInvoiceId : `new-${prefillVersion}`}
          invoiceId={selectedInvoiceId || undefined}
          prefill={view === "create" ? invoicePrefill || undefined : undefined}
          onCancel={() => goBack("history")}
          onSuccess={() => {
            setView("recurring");
            loadData();
          }}
          onView={(id) => {
            setView("view", id);
            loadData();
          }}
          onDeleteSuccess={() => {
            setView("history");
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
          // Closing an invoice steps back, so the list keeps its status filter.
          onSelect={(id) => (id ? setView(tab.view, id) : goBack(tab.view))}
          onSelectTab={(next) => setView(next.view, null)}
          onSelectStatus={navigateToHistory}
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

    // Default dashboard view. Runs of KPI tiles share one row that always
    // fills the width; wide widgets sit in the two-column grid around them.
    const blocks: Array<{ key: string; kpis?: WidgetType[]; widget?: WidgetType }> = [];
    for (const widgetType of dashboardLayout) {
      if (KPI_WIDGETS[widgetType]) {
        const last = blocks[blocks.length - 1];
        if (last?.kpis) last.kpis.push(widgetType);
        else blocks.push({ key: `kpis-${widgetType}`, kpis: [widgetType] });
      } else {
        blocks.push({ key: widgetType, widget: widgetType });
      }
    }
    const kpiSources: Record<string, Record<string, Kpi>> = {
      dashboard: dashboardKpisByType, received: analyticsKpisByType, paid: paidKpisByType,
    };

    const renderKpi = (widgetType: WidgetType) => {
      const config = KPI_WIDGETS[widgetType]!;
      const kpi = kpiSources[config.source][widgetType];
      if (!kpi) return null;
      const open = config.opens;
      const onClick = !open ? undefined
        : open.kind === "analytics" ? () => { setAnalyticsMode(open.mode); setView("analytics"); }
        : () => navigateToHistory(open.status);
      const flagged = config.tone === "danger" && ((kpi.valueCents ?? 0) > 0 || (kpi.valueCount ?? 0) > 0);
      return (
        <KPIWidget
          key={widgetType}
          label={WIDGET_LABELS[widgetType] ?? kpi.label}
          value={getKpiDisplayValue(kpi)}
          trend={kpi.trend}
          tone={flagged ? "danger" : undefined}
          hint={config.hint}
          isClickable={Boolean(onClick)}
          onClick={onClick}
        />
      );
    };

    return (
      <>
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

        {showDashboardCustomization && (
          <div className="widgets-section-head">
            <h2 className="widgets-section-title">At a glance</h2>
            <div className="widgets-section-actions">
              <button onClick={() => setIsCustomizing(!isCustomizing)} className={isCustomizing ? "primaryButton" : "secondaryButton"} aria-expanded={isCustomizing}>
                <LayoutGrid aria-hidden="true" size={16} />
                {isCustomizing ? "Done" : "Customize"}
              </button>
              {!isCustomizing && (
                <button onClick={handleNewInvoice} className="primaryButton">
                  <Plus aria-hidden="true" size={16} />
                  New invoice
                </button>
              )}
            </div>
          </div>
        )}

        {showDashboardCustomization && isCustomizing && (
          <div className="card widget-panel" style={{ marginBottom: '2rem' }}>
            <div className="card-header">
              <h3>Choose what the dashboard shows</h3>
            </div>
            <WidgetPicker selected={dashboardLayout} onToggle={toggleWidget} />
          </div>
        )}

        <div className="dashboard-grid">
          {blocks.map((block) => {
            if (block.kpis) {
              const tiles = block.kpis.map(renderKpi).filter(Boolean);
              return tiles.length ? <div key={block.key} className="col-span-4 kpi-row">{tiles}</div> : null;
            }
            if (block.widget === 'revenue_trend') {
              return (
                <div key={block.key} className="col-span-2">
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
            if (block.widget === 'spending_trend') {
              return (
                <div key={block.key} className="col-span-2">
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
            if (block.widget === 'recent_invoices') {
              return (
                <div key={block.key} className="col-span-4">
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
                    onViewAll={() => setView("history")}
                    userCurrency={userCurrency}
                  />
                </div>
              );
            }
            return null;
          })}
        </div>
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
      {error && user && (
        <Notice tone="error" title="The dashboard could not refresh" action={<button className="secondaryButton" onClick={() => window.location.reload()}>Retry</button>}>
          {error}
        </Notice>
      )}
      {view !== "analytics" && reportingWarnings.length > 0 && (
        <Notice tone="warning" title="Reporting is incomplete">
          {reportingWarnings.map(warning => <p key={warning}>{warning}</p>)}
        </Notice>
      )}
      {/* A crash on one screen leaves the sidebar usable, and moving to
          another screen clears it. */}
      <ErrorBoundary resetKey={`${view}:${selectedInvoiceId ?? ""}`}>
        {renderContent()}
      </ErrorBoundary>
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
                  <X aria-hidden="true" size={18} />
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
