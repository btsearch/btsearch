import { useTranslation } from "react-i18next";

import { useNow } from "@/hooks/useNow";
import { formatFullDate } from "@/lib/format";

const MINUTE_MS = 60_000;
const HOUR_MINUTES = 60;
const DAY_HOURS = 24;

function formatWaitingTime(since: string, now: number, language: string): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / MINUTE_MS));
  const hours = Math.floor(minutes / HOUR_MINUTES);
  const days = Math.floor(hours / DAY_HOURS);

  let unit = "minute";
  let value = minutes;
  if (days > 0) {
    unit = "day";
    value = days;
  } else if (hours > 0) {
    unit = "hour";
    value = hours;
  }
  return new Intl.NumberFormat(language, { style: "unit", unit, unitDisplay: "long" }).format(value);
}

export function WaitingTime({ since }: { since: string }) {
  const { i18n } = useTranslation();
  const now = useNow();

  return (
    <time dateTime={since} title={formatFullDate(since, i18n.language)} className="whitespace-nowrap text-muted-foreground tabular-nums">
      {formatWaitingTime(since, now, i18n.language)}
    </time>
  );
}
