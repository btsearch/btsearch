import { useTranslation } from "react-i18next";

import type { UserIdentity } from "../api";
import { useUserLabel } from "../userLabel";
import { useVisibilityActions } from "../useVisibilityActions";
import { ConfirmDialog } from "@/features/settings/components/confirmDialog";

type BlockUserDialogProps = {
  user: UserIdentity;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function BlockUserDialog({ user, open, onOpenChange }: BlockUserDialogProps) {
  const { t } = useTranslation("moderation");
  const { blockMutation } = useVisibilityActions();
  const label = useUserLabel(user);

  function confirmBlock() {
    if (blockMutation.isPending) return;
    blockMutation.mutate({ id: user.id, label }, { onSuccess: () => onOpenChange(false) });
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!blockMutation.isPending) onOpenChange(nextOpen);
      }}
      title={t("block.title", { user: label })}
      description={t("block.description")}
      confirmLabel={t("block.confirm")}
      pending={blockMutation.isPending}
      onConfirm={confirmBlock}
    />
  );
}
