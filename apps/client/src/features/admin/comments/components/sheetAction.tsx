import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

type SheetActionProps = {
  label: string;
  icon?: IconSvgElement;
  variant?: "default" | "outline" | "destructive";
  isBusy?: boolean;
  isDisabled: boolean;
  onClick: () => void;
};

const SHEET_ACTION_CLASS = "cursor-pointer data-disabled:pointer-events-none data-disabled:opacity-50";

export function SheetAction({ label, icon, variant = "outline", isBusy = false, isDisabled, onClick }: SheetActionProps) {
  let lead = icon === undefined ? null : <HugeiconsIcon icon={icon} data-icon="inline-start" aria-hidden="true" />;
  if (isBusy) lead = <Spinner data-icon="inline-start" className="text-current" />;

  return (
    <Button type="button" variant={variant} className={SHEET_ACTION_CLASS} disabled={isDisabled} focusableWhenDisabled onClick={onClick}>
      {lead}
      {label}
    </Button>
  );
}
