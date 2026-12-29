import { createContext, useContext } from "react";

import type { ReportedContentQueue } from "../reportedContentSearch";
import type { MapLookups } from "@/features/map/data/mapLookups";

type ReportedContentListContext = {
  queue: ReportedContentQueue;
  lookups: MapLookups | undefined;
};

export const ReportedContentContext = createContext<ReportedContentListContext | null>(null);

export function useReportedContentList(): ReportedContentListContext {
  const list = useContext(ReportedContentContext);
  if (list === null) throw new Error("The reported content rows must render inside ReportedContentContext");
  return list;
}
