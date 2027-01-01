import type { Account } from "./schema";

export function isPurchaseAccount(account: Pick<Account, "accountType" | "isActive">) {
  return account.isActive === true &&
    (account.accountType === "expense" || account.accountType === "asset");
}
