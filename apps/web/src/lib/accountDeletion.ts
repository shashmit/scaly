import { DELETE_ACCOUNT_CONFIRMATION } from "../../../../convex/lib/account";

export async function deleteConfirmedAccount(confirmation: string, remove: (confirmation: string) => Promise<unknown>) {
  if (confirmation !== DELETE_ACCOUNT_CONFIRMATION) throw new Error(`Type "${DELETE_ACCOUNT_CONFIRMATION}" exactly to confirm.`);
  return remove(confirmation);
}
