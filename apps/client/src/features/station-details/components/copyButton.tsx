import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { TOOLTIP_DELAY_MS, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type CopyButtonProps = {
  text: string;
  compact?: boolean;
  fieldLabel?: string;
};

export function CopyButton({ text, compact = false, fieldLabel }: CopyButtonProps) {
  const { t } = useTranslation(["stationDetails", "common"]);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => toast.error(t("copyFailed")));
  };
  let label = t(copied ? "common:actions.copied" : "common:actions.copy");
  if (fieldLabel) label = t(copied ? "common:actions.copiedField" : "common:actions.copyField", { field: fieldLabel });

  return (
    <Tooltip>
      <TooltipTrigger
        delay={TOOLTIP_DELAY_MS}
        type="button"
        aria-label={label}
        onClick={handleCopy}
        className={cn(
          compact ? "p-0.5 shrink-0" : "p-1",
          "hover:bg-muted rounded transition-[background-color,opacity] cursor-pointer",
          "opacity-0 group-hover/copy:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100",
          copied && "opacity-100",
        )}
      >
        {copied ? (
          <HugeiconsIcon icon={Tick02Icon} className={cn(compact ? "size-3" : "size-3.5", "text-emerald-500")} aria-hidden="true" />
        ) : (
          <HugeiconsIcon icon={Copy01Icon} className={cn(compact ? "size-3" : "size-3.5", "text-muted-foreground")} aria-hidden="true" />
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
