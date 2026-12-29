import { type FocusEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";

const LINE_CLAMP = {
  2: "line-clamp-2",
  3: "line-clamp-3",
  4: "line-clamp-4",
  6: "line-clamp-6",
} as const;

type ClampedTextProps = {
  text: string;
  lines: keyof typeof LINE_CLAMP;
  canExpand?: boolean;
  expandLabel?: string;
  className?: string;
  expandedClassName?: string;
  toggleClassName?: string;
  onExpand?: () => void;
  children?: ReactNode;
};

export function ClampedText({
  text,
  lines,
  canExpand = true,
  expandLabel,
  className,
  expandedClassName,
  toggleClassName,
  onExpand,
  children = text,
}: ClampedTextProps) {
  const { t } = useTranslation("common");
  const textRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const element = textRef.current;
    if (element === null || expanded || !canExpand) return;
    const measure = () => setOverflowing(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [canExpand, expanded, text]);

  const toggle = () => {
    if (!expanded) onExpand?.();
    setExpanded((current) => !current);
  };

  const expandForFocusedLink = (event: FocusEvent) => {
    if (overflowing && !expanded && event.target.matches(":focus-visible")) toggle();
  };

  return (
    <>
      <p
        ref={textRef}
        onFocus={expandForFocusedLink}
        className={cn("whitespace-pre-line wrap-break-word", expanded ? expandedClassName : LINE_CLAMP[lines], className)}
      >
        {children}
      </p>
      {canExpand && overflowing ? (
        <button
          type="button"
          aria-expanded={expanded}
          className={cn(
            "cursor-pointer rounded-sm font-semibold text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
            toggleClassName,
          )}
          onClick={toggle}
        >
          {expanded ? t("actions.showLess") : (expandLabel ?? t("actions.showMore"))}
        </button>
      ) : null}
    </>
  );
}
