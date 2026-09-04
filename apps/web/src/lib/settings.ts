/** The preferences the Settings page edits, as stored on the user. */
export interface SettingsDraft {
  defaultCurrency: string;
  theme: "light" | "dark";
  defaultInvoiceTemplate: string;
}

/** True when the draft differs from what was last saved, so Save has work to do. */
export function settingsChanged(saved: SettingsDraft, draft: SettingsDraft): boolean {
  return (
    saved.defaultCurrency !== draft.defaultCurrency ||
    saved.theme !== draft.theme ||
    saved.defaultInvoiceTemplate !== draft.defaultInvoiceTemplate
  );
}

interface NamedUser {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

export function displayNameFor(user: NamedUser | null | undefined): string {
  if (!user) return "Your account";
  return user.fullName || [user.firstName, user.lastName].filter(Boolean).join(" ") || "Your account";
}

export function initialsFor(name: string): string {
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return initials || "?";
}
