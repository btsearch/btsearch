import { userLists } from "@openbts/drizzle";
import { eq } from "drizzle-orm";

import type { DbTx } from "../../types/global.js";
import type { AuditRecorder } from "../audit/index.js";
import type { UserListRow } from "./visibility.js";

export async function removeUserList(tx: DbTx, audit: AuditRecorder, list: UserListRow): Promise<void> {
  await tx.delete(userLists).where(eq(userLists.id, list.id));
  await audit.log({ entity: "user_lists", op: "delete", recordId: list.id, old: list });
}
