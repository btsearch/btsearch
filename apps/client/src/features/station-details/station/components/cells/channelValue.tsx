import { useTranslation } from "react-i18next";

import { ValuePopover } from "./valuePopover";

const KHZ_PER_MHZ = 1000;
const MHZ_FORMAT: Intl.NumberFormatOptions = { minimumFractionDigits: 1, maximumFractionDigits: 3, useGrouping: false };

type ChannelValueProps = {
  channel: number;
  frequencyKhz: number | null;
};

export function ChannelValue({ channel, frequencyKhz }: ChannelValueProps) {
  const { i18n } = useTranslation();
  if (frequencyKhz === null) return <span>{channel}</span>;

  return <ValuePopover value={channel} detail={`${(frequencyKhz / KHZ_PER_MHZ).toLocaleString(i18n.language, MHZ_FORMAT)} MHz`} />;
}
