import type { MouseEvent, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { type BrandLook, BrandMark } from "@/components/cellular/brandMark";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getOperatorTintGradient } from "@/lib/cellular/operators";
import { hasModifierKey } from "@/lib/dom/keyboard";
import { cn } from "@/lib/utils";

const CHIP_CLASS =
  "inline-flex h-6 shrink-0 items-center gap-[5px] rounded-md px-[7px] whitespace-nowrap outline-none ring-1 ring-inset focus-visible:ring-2 focus-visible:ring-ring";

type SiblingChipProps = {
  brand: BrandLook | null;
  operatorName: string;
  number: string;
  href: string;
  isCurrent: boolean;
  onSelect: () => void;
  onPrefetch?: () => void;
  children?: ReactNode;
};

type SiblingStripNavProps = {
  ref?: Ref<HTMLElement>;
  children: ReactNode;
};

export function SiblingStripNav({ ref, children }: SiblingStripNavProps) {
  const { t } = useTranslation("stationDetails");

  return (
    <nav
      ref={ref}
      aria-label={t("page.stationsAtLocation")}
      className="scrollbar-hide flex shrink-0 items-center gap-1 overflow-x-auto border-b px-4 py-1.5 sm:px-6 md:flex-wrap md:overflow-x-visible"
    >
      <span aria-hidden="true" className="mr-1 shrink-0 whitespace-nowrap text-[11px] font-medium leading-4 text-muted-foreground">
        {t("dialog.atThisLocation")}
      </span>
      {children}
    </nav>
  );
}

export function SiblingChip({ brand, operatorName, number, href, isCurrent, onSelect, onPrefetch, children }: SiblingChipProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (hasModifierKey(event)) return;
    event.preventDefault();
    onSelect();
  };

  const chip = (
    <a
      aria-current={isCurrent ? "true" : undefined}
      tabIndex={isCurrent ? -1 : undefined}
      href={isCurrent ? undefined : href}
      onClick={isCurrent ? undefined : handleClick}
      onPointerEnter={isCurrent ? undefined : onPrefetch}
      onFocus={isCurrent ? undefined : onPrefetch}
      className={cn(CHIP_CLASS, isCurrent ? "bg-muted ring-foreground/30" : "cursor-pointer ring-border/60 transition-colors hover:bg-muted/50")}
      style={{ backgroundImage: isCurrent || brand === null ? undefined : getOperatorTintGradient(brand.color) }}
    />
  );

  return (
    <Tooltip>
      <TooltipTrigger render={chip}>
        <BrandMark brand={brand} size={14} />
        <span className="sr-only">{operatorName}</span>
        <span className={cn("font-mono text-[11px] leading-4", isCurrent ? "text-foreground" : "text-foreground/70")}>{number}</span>
        {children}
      </TooltipTrigger>
      <TooltipContent>{`${operatorName} ${number}`}</TooltipContent>
    </Tooltip>
  );
}
