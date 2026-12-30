import { Fragment, useState, useEffect } from "react";
import { Archive, MoreHorizontal, Pencil, Plus, RotateCcw, Star } from "lucide-react";
import { businessesApi } from "./lib/api";
import { invalidateBusinesses, type Business } from "./lib/business";
import { BusinessModal } from "./BusinessModal";
import { useFeedback } from "./components/Feedback";
import { EmptyState } from "./components/EmptyState";
import { Loader } from "./components/Loader";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu";

type Row = Business & { _id: string };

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

  const openEditor = (row: Row | null) => {
    setEditing(row);
    setShowModal(true);
  };

  if (loading && businesses.length === 0) return <Loader label="Loading businesses..." />;

  return (
    <div>
      {businesses.length === 0 ? (
        <EmptyState
          icon="ticket"
          title="No business on file"
          body="Add your own business, the one you bill from. It prints as the From block, so every invoice carries your name."
          action={<button type="button" className="primaryButton" onClick={() => openEditor(null)}>Add your business</button>}
        />
      ) : (
        <>
          <div className="section-head">
            <p className="section-note">Your own business, the one you bill from. It prints as From on every invoice, and new invoices start with the default.</p>
            <button type="button" className="primaryButton" onClick={() => openEditor(null)}>
              <Plus aria-hidden="true" size={16} />
              Add business
            </button>
          </div>
          <div className="table-container">
            <table className="table ledger-table ledger-table--people">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Phone</th>
                  <th>Tax ID</th>
                  <th>Status</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {businesses.map((row) => (
                  <tr key={row._id} className="history-row" onClick={() => openEditor(row)}>
                    <td className="cell-name is-strong">
                      {row.name}
                      {row.email && <span className="cell-note">{row.email}</span>}
                    </td>
                    <td className="cell-phone is-muted">{row.phone || "-"}</td>
                    <td className="cell-currency td-num is-muted">{row.taxId || "-"}</td>
                    <td className="cell-total">
                      {row.archived
                        ? <span className="status-pill cancelled">Archived</span>
                        : row._id === defaultId ? <span className="status-pill sent">Default</span> : null}
                    </td>
                    <td className="cell-actions td-end" onClick={(event) => event.stopPropagation()}>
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
                                    openEditor(row);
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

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
