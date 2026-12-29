import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { ReactElement } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const TOOLBAR_BUTTON = cn(buttonVariants({ variant: "ghost", size: "icon-lg" }), "cursor-pointer max-md:size-10");

export function LightboxToolbarTooltip({ label, shortcut }: { label: string; shortcut?: string }) {
  return (
    <TooltipContent side="bottom" className="dark flex items-center gap-2">
      {label}
      {shortcut ? <kbd className="rounded border border-background/30 px-1 font-sans text-[10px] leading-4 opacity-70">{shortcut}</kbd> : null}
    </TooltipContent>
  );
}

type LightboxToolbarButtonProps = {
  label: string;
  icon: IconSvgElement;
  shortcut?: string;
  pressed?: boolean;
  onClick?: () => void;
  render?: ReactElement;
  className?: string;
};

export function LightboxToolbarButton({ label, icon, shortcut, pressed, onClick, render, className }: LightboxToolbarButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={render ?? <button type="button" />}
        aria-label={label}
        aria-pressed={pressed}
        onClick={onClick}
        className={cn(TOOLBAR_BUTTON, pressed ? "bg-primary/10 text-primary hover:text-primary" : "text-foreground/80", className)}
      >
        <HugeiconsIcon icon={icon} className="size-5" aria-hidden="true" />
      </TooltipTrigger>
      <LightboxToolbarTooltip label={label} shortcut={shortcut} />
    </Tooltip>
  );
}
