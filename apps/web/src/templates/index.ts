import type { ReactElement } from "react";
// Loaded with the templates rather than at the app entry, so the stylesheet
// travels with the code that needs it.
import "./invoice-templates.css";
import type { InvoiceView } from "../lib/invoiceView";
import { ClassicTemplate } from "./ClassicTemplate";
import { ModernTemplate } from "./ModernTemplate";
import { MinimalTemplate } from "./MinimalTemplate";
import { BoldTemplate } from "./BoldTemplate";
import { LedgerTemplate } from "./LedgerTemplate";
import { EditorialTemplate } from "./EditorialTemplate";
import { KamiTemplate } from "./KamiTemplate";

/**
 * Mirrors convex/lib/invoiceTemplate.ts. Duplicated rather than imported so the
 * web bundle does not pull in convex/values; index.test.js asserts they match.
 */
export const INVOICE_TEMPLATE_IDS = [
  "classic",
  "modern",
  "minimal",
  "bold",
  "ledger",
  "editorial",
  "kami",
] as const;

export type InvoiceTemplateId = (typeof INVOICE_TEMPLATE_IDS)[number];
export const DEFAULT_TEMPLATE_ID: InvoiceTemplateId = "classic";

export interface InvoiceTemplateProps {
  view: InvoiceView;
}
export type InvoiceTemplateComponent = (props: InvoiceTemplateProps) => ReactElement;

export interface InvoiceTemplateEntry {
  id: InvoiceTemplateId;
  name: string;
  description: string;
  component: InvoiceTemplateComponent;
}

export const INVOICE_TEMPLATES: readonly InvoiceTemplateEntry[] = [
  { id: "classic", name: "Classic", description: "A careful business document. The amount and due date lead.", component: ClassicTemplate },
  { id: "modern", name: "Modern", description: "Ink header band with the amount due. Corporate.", component: ModernTemplate },
  { id: "minimal", name: "Minimal", description: "Whitespace and one very large, light figure.", component: MinimalTemplate },
  { id: "bold", name: "Bold", description: "Oversized wordmark and a terracotta amount block.", component: BoldTemplate },
  { id: "ledger", name: "Ledger", description: "A ruled, numbered form. Fits long item lists.", component: LedgerTemplate },
  { id: "editorial", name: "Editorial", description: "Centred serif letterhead on cream paper.", component: EditorialTemplate },
  { id: "kami", name: "Kami", description: "Warm parchment, ink-blue rules, serif hierarchy.", component: KamiTemplate },
];

export function resolveTemplateId(id: unknown): InvoiceTemplateId {
  return (INVOICE_TEMPLATE_IDS as readonly string[]).includes(id as string)
    ? (id as InvoiceTemplateId)
    : DEFAULT_TEMPLATE_ID;
}

/** Unknown or absent -> the classic entry. Never throws. */
export function resolveTemplate(id: unknown): InvoiceTemplateEntry {
  const resolved = resolveTemplateId(id);
  return INVOICE_TEMPLATES.find((t) => t.id === resolved) ?? INVOICE_TEMPLATES[0];
}
