import { Fragment, useState, useEffect } from "react";
import { customersApi } from "./lib/api";
import { AddCustomerModal } from "./AddCustomerModal";
import { useFeedback } from "./components/Feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BusinessProfile } from "./BusinessProfile";
import { EmptyState } from "./components/EmptyState";
import { ListPager } from "./components/ListPager";
import { clampPage, hasPages, pageCount, pageSlice } from "./lib/listPaging";
import { ConnectModal } from "./ConnectModal";
import { connectionsApi } from "./lib/api";
import { Badge } from "@/components/ui/badge";
import { MoreHorizontal, Pencil, Trash2, Unplug } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";

export type CustomerActionId = "edit" | "disconnect" | "delete";

export const customerActionIds = (connectionStatus?: string): CustomerActionId[] => [
  "edit",
  ...(connectionStatus === "active" ? (["disconnect"] as const) : []),
  "delete",
];

export function Customers() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showConnect, setShowConnect] = useState(false);
  const [connections, setConnections] = useState<Awaited<ReturnType<typeof connectionsApi.list>>["connections"]>([]);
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
      const conn = await connectionsApi.list();
      setConnections(conn.connections || []);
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
  }, []);

  const handleDelete = async (customerId: string, customerName: string) => {
    const confirmed = await showConfirm({
      title: "Delete Customer?",
      message: `Are you sure you want to delete ${customerName}? This cannot be undone.`,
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

  const connectionFor = (customer: any) =>
    connections.find((c) => c.myCustomerId === customer._id);

  const handleDisconnect = async (customer: any) => {
    const conn = connectionFor(customer);
    if (!conn) return;
    const confirmed = await showConfirm({
      title: `Disconnect from ${conn.otherBusinessName}?`,
      message: "Neither side can send new invoices. Invoices already sent stay visible to both.",
      confirmLabel: "Disconnect",
      variant: "warning",
    });
    if (!confirmed) return;
    const toastId = showLoading({ title: "Disconnecting" });
    try {
      await connectionsApi.revoke(conn.connectionId);
      await loadCustomers();
      updateToast(toastId, { variant: "success", title: "Disconnected", message: `${conn.otherBusinessName} can no longer send you invoices.`, duration: 3000 });
    } catch (err: any) {
      updateToast(toastId, { variant: "error", title: "Couldn't disconnect", message: err?.message || "Try again.", duration: 5000 });
    }
  };

  // Customers arrive whole, so paging is a slice. Clamping matters because
  // deleting the last customer on a page would otherwise strand the table on a
  // page that no longer exists.
  const currentPage = clampPage(page, customers.length);
  const visibleCustomers = pageSlice(customers, currentPage);

  return (
    <div className="page page-padded page-content">
      <div>
        <p className="header-subtitle">People · {tab === "business" ? "who you invoice as" : "who you invoice"}</p>
        <h1 className="header-title">{tab === "business" ? "Business" : "Customers"}</h1>
        <p className="header-lede">
          {tab === "business"
            ? "Your own details, printed as From on every invoice."
            : "Everyone you bill, with their currency and history."}
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "business" | "customers")} className="mt-6">
        {/* Styling lives in styles.css (.section-tabs / .section-tab) — see the
            note there on why this can't be Tailwind utilities. */}
        <TabsList className="section-tabs">
          {([
            ["business", "Business"],
            ["customers", "Customers"],
          ] as const).map(([value, label]) => (
            <TabsTrigger key={value} value={value} className="section-tab">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="business" className="mt-6">
          <BusinessProfile />
        </TabsContent>

        <TabsContent value="customers" className="mt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-sm text-muted-foreground">
          Connect with another Scaly business using its code, or add a customer manually.
        </p>
        <div className="flex items-center gap-2">
          <button type="button" className="secondaryButton" onClick={() => setShowConnect(true)}>
            Connect with code
          </button>
          <Button onClick={() => setShowAddModal(true)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add Customer
          </Button>
        </div>
      </div>

      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Currency</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.length > 0 ? (
              visibleCustomers.map((customer) => (
                <TableRow key={customer._id}>
                  <TableCell className="font-medium">
                    {customer.name}
                    {connectionFor(customer)?.status === "active" && <Badge className="ml-2" variant="info">Connected</Badge>}
                    {connectionFor(customer)?.status === "revoked" && <Badge className="ml-2" variant="muted">Disconnected</Badge>}
                  </TableCell>
                  <TableCell>{customer.email || "-"}</TableCell>
                  <TableCell>{customer.phone || "-"}</TableCell>
                  <TableCell>{customer.billingAddress ? customer.billingAddress.split(',')[1] || customer.billingAddress : "-"}</TableCell>
                  <TableCell>{customer.currency || "USD"}</TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="invoice-more-trigger"
                          aria-label={`More actions for ${customer.name}`}
                        >
                          <MoreHorizontal aria-hidden="true" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
                        {customerActionIds(connectionFor(customer)?.status).map((actionId) => (
                          <Fragment key={actionId}>
                            {actionId === "delete" && <DropdownMenuSeparator />}
                            <DropdownMenuItem
                              className={`invoice-action-menu-item ${actionId === "delete" ? "invoice-action-menu-danger" : ""}`}
                              onSelect={() => {
                                if (actionId === "edit") {
                                  setEditingCustomer(customer);
                                  setShowAddModal(true);
                                } else if (actionId === "disconnect") {
                                  void handleDisconnect(customer);
                                } else {
                                  void handleDelete(customer._id, customer.name);
                                }
                              }}
                            >
                              {actionId === "edit" && <Pencil aria-hidden="true" />}
                              {actionId === "disconnect" && <Unplug aria-hidden="true" />}
                              {actionId === "delete" && <Trash2 aria-hidden="true" />}
                              {actionId === "edit" ? "Edit customer" : actionId === "disconnect" ? "Disconnect" : "Delete customer"}
                            </DropdownMenuItem>
                          </Fragment>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="p-0">
                  {loading ? (
                    <div className="py-12 text-center text-muted-foreground">Loading customers...</div>
                  ) : (
                    <EmptyState
                      icon="people"
                      title="No customers yet"
                      body="Add the first client you bill. Their details fill in the Bill To block on every invoice."
                      action={<Button onClick={() => setShowAddModal(true)}>Add a customer</Button>}
                    />
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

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

      {showConnect && (
        <ConnectModal
          onClose={() => setShowConnect(false)}
          onConnected={(result) => {
            setShowConnect(false);
            loadCustomers();
            updateToast(showLoading({ title: "Connecting" }), {
              variant: "success",
              title: result.alreadyConnected ? `Already connected to ${result.businessName}` : `Connected to ${result.businessName}`,
              message: "They're in your customers now. Invoice them and press Send.",
              duration: 4000,
            });
          }}
        />
      )}

      {showAddModal && (
        <AddCustomerModal
          onClose={() => {
            setShowAddModal(false);
            setEditingCustomer(null);
          }}
          customer={editingCustomer}
          onSuccess={(newCustomer) => {
            if (editingCustomer) {
              setCustomers(customers.map(c => c._id === newCustomer._id ? { ...newCustomer, _id: c._id } : c));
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
