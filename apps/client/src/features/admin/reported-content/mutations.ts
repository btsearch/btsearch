import type { ReportedContent, ReportedContentUpdate } from "@openbts/shared/contract";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { resolveReportedContent } from "./api";
import { invalidateRemovedContentQueries, invalidateReportedContentLists, invalidateReportedContentQueries, storeResolvedContent } from "./queries";
import { ApiResponseError, isConflict, showApiError } from "@/lib/api";

export type ReportDecision = ReportedContentUpdate["status"];

const PHOTO_OUTSIDE_AREA_CODE = "INSUFFICIENT_PERMISSIONS";

export type Resolution = {
  item: ReportedContent;
  decision: ReportDecision;
};

function isPhotoOutsideArea(error: unknown, { item, decision }: Resolution): boolean {
  if (item.targetType !== "photo" || decision !== "removed" || !(error instanceof ApiResponseError)) return false;
  return error.errors.some(({ code }) => code === PHOTO_OUTSIDE_AREA_CODE);
}

export function useReportResolution() {
  const { t } = useTranslation("admin");
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: ({ item, decision }: Resolution) => resolveReportedContent(item.id, { status: decision }),
    onSuccess: (resolved, { item, decision }) => {
      storeResolvedContent(queryClient, resolved);
      invalidateReportedContentLists(queryClient);
      if (decision === "removed") {
        invalidateRemovedContentQueries(queryClient, item);
        toast.success(t(`reportedContent.targets.${item.targetType}.removed`));
      } else toast.success(t(`reportedContent.targets.${item.targetType}.kept`));
    },
    onError: (error, resolution) => {
      if (isConflict(error)) toast.error(t("reportedContent.errors.alreadyResolved"));
      else if (isPhotoOutsideArea(error, resolution)) toast.error(t("reportedContent.errors.photoOutsideArea"));
      else showApiError(error);
      if (error instanceof ApiResponseError) invalidateReportedContentQueries(queryClient);
    },
  });

  return {
    pending: mutation.isPending ? mutation.variables : null,
    resolve: mutation.mutate,
  };
}
