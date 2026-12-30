import { Fragment, useState, useEffect } from "react";
import { Archive, Copy, MoreHorizontal, Pencil, RotateCcw, Star } from "lucide-react";
import { businessesApi } from "./lib/api";
import { invalidateBusinesses, type Business } from "./lib/business";
import { BusinessModal } from "./BusinessModal";
import { useFeedback } from "./components/Feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "./components/EmptyState";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";

type Row = Business & { _id: string; connectCode?: string | null };

export type BusinessActionId = "make-default" | "edit" | "archive" | "restore";

export const businessActionIds = (isDefault: boolean, archived: boolean): BusinessActionId[] => {
  if (archived) return ["edit", "restore"];
  return isDefault ? ["edit", "archive"] : ["make-default", "edit", "archive"];
};

/**
 * The businesses you invoice AS. Mirrors the Customers table: same shape, same
 * actions, describing the sender rather than the recipient.
 */
export function BusinessProfile() {
  const [businesses, setBusinesses] = useState<Row[]>([]);
  const [defaultId, setDefaultId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const { showConfirm, showLoading, updateToast } = useFeedback();

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    try {
      setLoading(true);
      const res = await businessesApi.list({ includeArchived: true });
      setBusinesses((res.businesses ?? []) as Row[]);
      setDefaultId(res.defaultBusinessId ?? null);
    } catch (err) {
      console.error("Failed to load businesses", err);
    } finally {
      setLoading(false);
    }
  };

  const handleSetDefault = async (row: Row) => {
    const toastId = showLoading({
      title: "Updating default",
      message: `Making ${row.name} the default sender...`,
    });
    try {
      await businessesApi.setDefault(row._id);
      setDefaultId(row._id);
      invalidateBusinesses();
      updateToast(toastId, {
        variant: "success",
        title: "Default updated",
        message: `New invoices default to ${row.name}.`,
        duration: 3000,
      });
    } catch (err: any) {
      updateToast(toastId, {
        variant: "error",
        title: "Update failed",
        message: err?.message || "Unable to set the default.",
        duration: 5000,
      });
    }
  };

  const handleArchive = async (row: Row) => {
    const archiving = !row.archived;
    if (archiving) {
      const confirmed = await showConfirm({
        title: "Archive business?",
        message: `${row.name} will be hidden from new invoices. Invoices already issued from it keep their details.`,
        confirmLabel: "Archive",
      });
      if (!confirmed) return;
    }

    const toastId = showLoading({
      title: archiving ? "Archiving" : "Restoring",
      message: `${archiving ? "Hiding" : "Restoring"} ${row.name}...`,
    });
    try {
      await businessesApi.archive(row._id, archiving);
      invalidateBusinesses();
      await load();
      updateToast(toastId, {
        variant: "success",
        title: archiving ? "Business archived" : "Business restored",
        message: archiving
          ? "It no longer appears when creating an invoice."
          : "It can be selected again.",
        duration: 3000,
      });
    } catch (err: any) {
      // The server refuses when an active recurring schedule still points here,
      // and that reason has to reach the user rather than a generic failure.
      updateToast(toastId, {
        variant: "error",
        title: archiving ? "Archive failed" : "Restore failed",
        message: err?.message || "Unable to update the business.",
        duration: 6000,
      });
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      updateToast(showLoading({ title: "Code copied" }), {
        variant: "success",
        title: "Code copied",
        message: "Share it with a business that uses Scaly.",
        duration: 2500,
      });
    } catch {
      updateToast(showLoading({ title: "Copy failed" }), {
        variant: "error",
        title: "Couldn't copy",
        message: `Your code is ${code}`,
        duration: 5000,
      });
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-sm text-muted-foreground">
          {businesses.length === 0 && !loading
            ? "Add the business you invoice as — it prints as the From block."
            : "Share a business's connect code and other Scaly users can send you invoices directly. The one marked Default is pre-selected on new invoices."}
        </p>
        <Button
          onClick={() => {
            setEditing(null);
            setShowModal(true);
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Add Business
        </Button>
      </div>

      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Tax ID</TableHead>
              <TableHead>Connect code</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {businesses.length > 0 ? (
              businesses.map((row) => (
                <TableRow key={row._id}>
                  <TableCell className="font-medium">
                    {row.name}
                    {row._id === defaultId && (
                      <Badge className="ml-2" variant="brand">Default</Badge>
                    )}
                    {row.archived && (
                      <Badge className="ml-2" variant="muted">Archived</Badge>
                    )}
                  </TableCell>
                  <TableCell>{row.email || "-"}</TableCell>
                  <TableCell>{row.phone || "-"}</TableCell>
                  <TableCell>{row.taxId || "-"}</TableCell>
                  <TableCell>
                    {/* An archived business cannot be connected to, so its code is not offered. */}
                    {row.connectCode && !row.archived ? (
                      <div className="code-chip-row">
                        <code className="code-chip">{row.connectCode}</code>
                        <button
                          type="button"
                          className="invoice-more-trigger code-copy-trigger"
                          aria-label={`Copy connect code for ${row.name}`}
                          title="Copy connect code"
                          onClick={() => copyCode(row.connectCode!)}
                        >
                          <Copy aria-hidden="true" />
                        </button>
                      </div>
                    ) : "-"}
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="invoice-more-trigger"
                          aria-label={`More actions for ${row.name}`}
                        >
                          <MoreHorizontal aria-hidden="true" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" sideOffset={8} className="invoice-action-menu">
                        {businessActionIds(row._id === defaultId, Boolean(row.archived)).map((actionId) => (
                          <Fragment key={actionId}>
                            {(actionId === "archive" || actionId === "restore") && <DropdownMenuSeparator />}
                            <DropdownMenuItem
                              className="invoice-action-menu-item"
                              onSelect={() => {
                                if (actionId === "make-default") void handleSetDefault(row);
                                else if (actionId === "edit") {
                                  setEditing(row);
                                  setShowModal(true);
                                } else {
                                  void handleArchive(row);
                                }
                              }}
                            >
                              {actionId === "make-default" && <Star aria-hidden="true" />}
                              {actionId === "edit" && <Pencil aria-hidden="true" />}
                              {actionId === "archive" && <Archive aria-hidden="true" />}
                              {actionId === "restore" && <RotateCcw aria-hidden="true" />}
                              {actionId === "make-default" ? "Make default" :
                                actionId === "edit" ? "Edit business" :
                                actionId === "archive" ? "Archive business" : "Restore business"}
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
                    <div className="py-12 text-center text-muted-foreground">Loading businesses...</div>
                  ) : (
                    <EmptyState
                      icon="ticket"
                      title="No business on file"
                      body="Add the business you invoice as. It prints as the From block, so every invoice carries your name."
                      action={<Button onClick={() => { setEditing(null); setShowModal(true); }}>Add your business</Button>}
                    />
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {showModal && (
        <BusinessModal
          business={editing ?? undefined}
          onClose={() => {
            setShowModal(false);
            setEditing(null);
          }}
          onSuccess={() => {
            setShowModal(false);
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
