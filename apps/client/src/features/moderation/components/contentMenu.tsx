import { Flag02Icon, MoreHorizontalCircle01Icon, UserBlock01Icon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type ContentMenuProps = {
  type: "comment" | "list" | "user";
  size?: "icon" | "icon-xs";
  disabled?: boolean;
  onReport: () => void;
  onHide?: () => void;
  onBlock?: () => void;
};

export function ContentMenu({ type, size = "icon", disabled = false, onReport, onHide, onBlock }: ContentMenuProps) {
  const { t } = useTranslation("moderation");
  const label = t(`menu.${type}`);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button type="button" variant="ghost" size={size} className="cursor-pointer text-muted-foreground" aria-label={label} title={label} />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalCircle01Icon} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        <DropdownMenuItem className="cursor-pointer" onClick={onReport}>
          <HugeiconsIcon icon={Flag02Icon} aria-hidden="true" />
          {t(`report.${type}`)}
        </DropdownMenuItem>
        {onHide ? (
          <DropdownMenuItem className="cursor-pointer" onClick={onHide}>
            <HugeiconsIcon icon={ViewOffSlashIcon} aria-hidden="true" />
            {type === "list" ? t("hide.list") : t("hide.comment")}
          </DropdownMenuItem>
        ) : null}
        {onBlock ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" className="cursor-pointer" onClick={onBlock}>
              <HugeiconsIcon icon={UserBlock01Icon} aria-hidden="true" />
              {t("block.action")}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
