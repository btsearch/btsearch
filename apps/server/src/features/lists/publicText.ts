import { assertTextAllowed } from "../textFilter/filter.js";
import type { UserListRow } from "./visibility.js";

type ListText = Pick<UserListRow, "name" | "description" | "is_public">;

export function assertPublicTextAllowed(next: ListText, current?: ListText): void {
  if (!next.is_public) return;

  const isShownAlready = current?.is_public === true && next.name === current.name && next.description === current.description;
  if (!isShownAlready) assertTextAllowed(next.name, next.description);
}
