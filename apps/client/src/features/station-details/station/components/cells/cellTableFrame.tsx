import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { RatType } from "@/features/shared/rat";
import { RatGenerationLabel } from "@/features/shared/RatGenerationLabel";
import { useHorizontalScroll } from "@/hooks/useHorizontalScroll";
import { cn } from "@/lib/utils";

const HEADER_CELL_CLASS = "px-4 py-2 text-left font-medium text-muted-foreground";
const BAND_HEADER_CELL_CLASS = cn("w-px whitespace-nowrap", HEADER_CELL_CLASS);

type CellTableFrameProps = {
  rat: RatType;
  cellCount: number;
  chips?: ReactNode;
  columns: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
};

type CellTableHeaderCellProps = {
  label: string;
  tooltip?: string;
  isBand?: boolean;
};

export function CellTableFrame({ rat, cellCount, chips, columns, children, footer }: CellTableFrameProps) {
  const { t } = useTranslation("common");
  const [open, setOpen] = useState(true);
  const scrollRef = useHorizontalScroll<HTMLDivElement>();

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="overflow-hidden rounded-xl border">
      <div className={cn("relative flex items-start gap-2 bg-muted/50 px-4 py-2", open && "border-b")}>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">
          <CollapsibleTrigger className="flex min-h-6 cursor-pointer items-center gap-2 after:absolute after:inset-0">
            <RatGenerationLabel rat={rat} />
            <span className="text-sm font-semibold">{rat}</span>
            <span className="text-xs text-muted-foreground">({t("labels.cells", { count: cellCount })})</span>
          </CollapsibleTrigger>
          {chips === undefined ? null : <div className="flex flex-wrap items-center gap-1.5">{chips}</div>}
        </div>
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none flex h-6 shrink-0 items-center transition-transform motion-reduce:transition-none",
            open && "rotate-180",
          )}
        >
          <HugeiconsIcon icon={ArrowDown01Icon} className="size-3.5 text-muted-foreground" />
        </span>
      </div>

      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-150 ease-out [&[hidden]:not([hidden='until-found'])]:hidden data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <div ref={scrollRef} className="overflow-x-auto">
          <table aria-label={rat} className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/30">{columns}</tr>
            </thead>
            <tbody>{children}</tbody>
          </table>
        </div>
        {footer}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function CellTableHeaderCell({ label, tooltip, isBand = false }: CellTableHeaderCellProps) {
  return (
    <th scope="col" className={isBand ? BAND_HEADER_CELL_CLASS : HEADER_CELL_CLASS}>
      {tooltip === undefined ? (
        label
      ) : (
        <Tooltip>
          <TooltipTrigger>
            <span className="cursor-help">{label}</span>
          </TooltipTrigger>
          <TooltipContent>{tooltip}</TooltipContent>
        </Tooltip>
      )}
    </th>
  );
}
