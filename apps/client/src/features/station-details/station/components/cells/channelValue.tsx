import { useTranslation } from "react-i18next";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const HOVER_DELAY_MS = 300;
const KHZ_PER_MHZ = 1000;
const MHZ_FORMAT: Intl.NumberFormatOptions = { minimumFractionDigits: 1, maximumFractionDigits: 3, useGrouping: false };

type ChannelValueProps = {
  channel: number;
  frequencyKhz: number | null;
};

export function ChannelValue({ channel, frequencyKhz }: ChannelValueProps) {
  const { i18n } = useTranslation();
  if (frequencyKhz === null) return <span>{channel}</span>;

  const frequencyText = `${(frequencyKhz / KHZ_PER_MHZ).toLocaleString(i18n.language, MHZ_FORMAT)} MHz`;

  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={HOVER_DELAY_MS}
        type="button"
        aria-label={`${channel}, ${frequencyText}`}
        className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {channel}
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto px-2 py-1 font-mono text-xs tabular-nums">
        {frequencyText}
      </PopoverContent>
    </Popover>
  );
}
