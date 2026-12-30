import { useState, useEffect } from "react";
import { customersApi, invoicesApi } from "./lib/api";
import { AddCustomerModal } from "./AddCustomerModal";
import { useFeedback } from "./components/Feedback";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BusinessProfile } from "./BusinessProfile";
import { EmptyState } from "./components/EmptyState";
import { ListPager } from "./components/ListPager";
import { clampPage, hasPages, pageCount, pageSlice } from "./lib/listPaging";
import { Loader } from "./components/Loader";
import { formatMoney } from "./lib/format";
import type { ClientGroup } from "./lib/invoiceGroups";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";

export function Customers() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  // What each customer has been billed. Loaded beside the list, never blocking it.
  const [totals, setTotals] = useState<{ currency: string; byId: Record<string, ClientGroup> } | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<any>(null);
  // "business" is you (the invoice sender), "customers" are the people you bill.
  const [tab, setTab] = useState<"business" | "customers">("customers");
  const [page, setPage] = useState(0);
  const { showConfirm, showLoading, updateToast } = useFeedback();

  const loadCustomers = async () => {
    try {
      setLoading(true);
      const res = await customersApi.list();
      setCustomers(res.customers || []);
    } catch (err: any) {
      console.error("Failed to load customers", err);
      updateToast("load-customers-error", {
        variant: "error",
        title: "Error loading customers",
        message: err.message || "Unknown error occurred",
        duration: 5000,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
    invoicesApi.listCustomerTotals()
      .then(res => setTotals({ currency: res.currency, byId: Object.fromEntries((res.customers || []).map(group => [group.customerId, group])) }))
      .catch(err => console.error("Failed to load customer totals", err));
  }, []);

  const handleDelete = async (customerId: string, customerName: string) => {
    const confirmed = await showConfirm({
      title: `Delete ${customerName}?`,
      message: "Their details are removed from your customers. This cannot be undone.",
      confirmLabel: "Delete",
      variant: "error",
    });

    if (!confirmed) return;

    const toastId = showLoading({
      title: "Deleting customer",
      message: "Removing customer profile...",
    });

    try {
      await customersApi.delete(customerId);
      setCustomers(customers.filter(c => c._id !== customerId));
      updateToast(toastId, {
        variant: "success",
        title: "Customer deleted",
        message: `${customerName} has been removed.`,
        duration: 3000,
      });
    } catch (err: any) {
      updateToast(toastId, {
        variant: "error",
        // The server refuses to delete a customer that still has invoices, and
        // that reason needs to reach the user rather than a generic failure.
        title: "Delete failed",
        message: err?.message || "Failed to delete customer.",
        duration: 6000,
      });
    }
  };

  const openEditor = (customer: any | null) => {
    setEditingCustomer(customer);
    setShowAddModal(true);
  };

  // Customers arrive whole, so paging is a slice. Clamping matters because
  // deleting the last customer on a page would otherwise strand the table on a
  // page that no longer exists.
  const currentPage = clampPage(page, customers.length);
  const visibleCustomers = pageSlice(customers, currentPage);

  const addButton = (
    <button type="button" className="primaryButton" onClick={() => openEditor(null)}>
      <Plus aria-hidden="true" size={16} />
      Add customer
    </button>
  );

  return (
    <div className="page page-padded page-content">
      <Tabs value={tab} onValueChange={(v) => setTab(v as "business" | "customers")}>
        <header className="header">
          <h1 className="header-title">Customers</h1>
          {tab === "customers" && <div className="header-actions">{addButton}</div>}
        </header>

        {/* Styling lives in styles.css (.section-tabs / .section-tab): with
            preflight off, Tailwind border utilities never paint here. */}
        <TabsList className="section-tabs">
          <TabsTrigger value="customers" className="section-tab">Customers</TabsTrigger>
          <TabsTrigger value="business" className="section-tab">Business</TabsTrigger>
        </TabsList>

        <TabsContent value="business" className="section-panel">
          <BusinessProfile />
        </TabsContent>

        <TabsContent value="customers" className="section-panel">
          <div className="section-head">
            <p className="section-note">Customers are the people and companies you bill. Business is your own business, the one you bill from.</p>
          </div>
          {customers.length === 0 ? (
            loading ? <Loader label="Loading customers..." /> : (
              <EmptyState
                icon="people"
                title="No customers yet"
                body="Add the first client you bill. Their details fill in the Bill To block on every invoice."
                action={<button type="button" className="primaryButton" onClick={() => openEditor(null)}>Add your first customer</button>}
              />
            )
          ) : (
            <div className="table-container">
              <table className="table ledger-table ledger-table--people">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th>Currency</th>
                    <th>Invoices</th>
                    <th className="td-end">Total billed</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCustomers.map((customer) => {
                    const billed = totals?.byId[customer._id];
                    return (
                      <tr key={customer._id} className="history-row" onClick={() => openEditor(customer)}>
                        <td className="cell-name is-strong">
                          {customer.name}
                          {customer.email && <span className="cell-note">{customer.email}</span>}
                        </td>
                        <td className="cell-phone is-muted">{customer.phone || "-"}</td>
                        <td className="cell-currency is-muted">{customer.currency || "Account default"}</td>
                        <td className="cell-count td-num is-muted">{totals ? billed?.invoiceCount ?? 0 : ""}</td>
                        <td className="cell-total td-num td-end is-strong">{billed && totals ? formatMoney(billed.totalCents, totals.currency) : totals ? "-" : ""}</td>
                        <td className="cell-actions td-end" onClick={(event) => event.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button type="button" className="invoice-more-trigger" aria-label={`More actions for ${customer.name}`}>
                                <MoreHorizontal aria-hidden="true" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
                              <DropdownMenuItem className="invoice-action-menu-item" onSelect={() => openEditor(customer)}>
                                <Pencil aria-hidden="true" />
                                Edit customer
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="invoice-action-menu-item invoice-action-menu-danger" onSelect={() => void handleDelete(customer._id, customer.name)}>
                                <Trash2 aria-hidden="true" />
                                Delete customer
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {hasPages(customers.length) && (
            <ListPager
              page={currentPage + 1}
              totalPages={pageCount(customers.length)}
              canPrev={currentPage > 0}
              canNext={currentPage + 1 < pageCount(customers.length)}
              onPrev={() => setPage(currentPage - 1)}
              onNext={() => setPage(currentPage + 1)}
              label="Customers"
            />
          )}
        </TabsContent>
      </Tabs>

      {showAddModal && (
        <AddCustomerModal
          onClose={() => {
            setShowAddModal(false);
            setEditingCustomer(null);
          }}
          customer={editingCustomer}
          onSuccess={(newCustomer) => {
            if (editingCustomer) {
              setCustomers(customers.map(c => c._id === newCustomer._id ? { ...c, ...newCustomer } : c));
            } else {
              setCustomers([...customers, newCustomer]);
            }
            setShowAddModal(false);
            setEditingCustomer(null);
          }}
        />
      )}
    </div>
  );
}
