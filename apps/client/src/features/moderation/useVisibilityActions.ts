import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { type HiddenContentRef, blockUser, hideContent, refreshVisibleContent, unblockUser, unhideContent } from "./api";
import { showApiError } from "@/lib/api";

type LabelledUser = { id: string; label: string };

export function useVisibilityActions() {
  const { t } = useTranslation("moderation");
  const queryClient = useQueryClient();

  function showUndoToast(message: string, undo: () => Promise<void>) {
    toast.success(message, {
      action: { label: t("undo"), onClick: () => void undo().then(() => refreshVisibleContent(queryClient), showApiError) },
    });
  }

  const hideMutation = useMutation({
    mutationFn: hideContent,
    onSuccess: (_result, content: HiddenContentRef) => {
      showUndoToast(t(`hidden.${content.type}`), () => unhideContent(content));
      void refreshVisibleContent(queryClient);
    },
    onError: showApiError,
  });
  const unhideMutation = useMutation({
    mutationFn: unhideContent,
    onSuccess: () => refreshVisibleContent(queryClient),
    onError: showApiError,
  });
  const blockMutation = useMutation({
    mutationFn: ({ id }: LabelledUser) => blockUser(id),
    onSuccess: (_result, { id, label }) => {
      showUndoToast(t("blocked", { user: label }), () => unblockUser(id));
      void refreshVisibleContent(queryClient);
    },
    onError: showApiError,
  });
  const unblockMutation = useMutation({
    mutationFn: unblockUser,
    onSuccess: () => refreshVisibleContent(queryClient),
    onError: showApiError,
  });

  return { hideMutation, unhideMutation, blockMutation, unblockMutation };
}
