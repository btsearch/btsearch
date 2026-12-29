import type { ReportedContent } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "@/features/settings/components/confirmDialog";

type RemoveContentDialogProps = {
  item: ReportedContent;
  open: boolean;
  isRemoving: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export function RemoveContentDialog({ item, open, isRemoving, onOpenChange, onConfirm }: RemoveContentDialogProps) {
  const { t } = useTranslation("admin");
  const texts = `reportedContent.targets.${item.targetType}` as const;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isRemoving) onOpenChange(isOpen);
      }}
      title={t(`${texts}.confirmTitle`)}
      description={t(`${texts}.confirmDescription`)}
      confirmLabel={t(`${texts}.remove`)}
      pending={isRemoving}
      onConfirm={onConfirm}
    />
  );
}
