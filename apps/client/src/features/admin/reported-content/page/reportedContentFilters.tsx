import { FilterIcon, Flag02Icon } from "@hugeicons/core-free-icons";
import type { ReportTarget } from "@openbts/shared/contract";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { ReportedContentQueue, ReportedContentTypeFilter } from "../reportedContentSearch";
import { MobileFilterChip, MobileFilterPanelTitle } from "@/components/ui/mobile-filter-chip";
import { QueueSwitch } from "@/components/ui/queue-switch";
import { MobileFilterOptions } from "@/features/admin/reference/components/shared/mobileFilterOptions";
import { REFERENCE_FILTER_LABEL_CLASS } from "@/features/admin/reference/components/shared/searchField";
import { SegmentedControl } from "@/features/settings/components/settingsPrimitives";

type QueueProps = {
  queue: ReportedContentQueue;
  openCount: number | undefined;
  onQueueChange: (queue: ReportedContentQueue) => void;
};

type TypeProps = {
  type: ReportedContentTypeFilter;
  targets: readonly ReportTarget[];
  onTypeChange: (type: ReportedContentTypeFilter) => void;
};

const QUEUES: readonly ReportedContentQueue[] = ["open", "resolved"];

function useQueueOptions(openCount: number | undefined) {
  const { t, i18n } = useTranslation("admin");

  return QUEUES.map((queue) => ({
    value: queue,
    label: t(`reportedContent.queue.${queue}`),
    count: queue === "open" && openCount !== undefined ? openCount.toLocaleString(i18n.language) : null,
  }));
}

function useTypeOptions(targets: readonly ReportTarget[]) {
  const { t } = useTranslation("admin");
  const types: ReportedContentTypeFilter[] = ["all", ...targets];

  return types.map((type) => ({
    value: type,
    label: type === "all" ? t("reportedContent.allTypes") : t(`reportedContent.targets.${type}.plural`),
  }));
}

export function ReportedContentQueueSwitch({ queue, openCount, onQueueChange }: QueueProps) {
  const { t } = useTranslation("admin");
  const options = useQueueOptions(openCount);

  return <QueueSwitch label={t("reportedContent.queue.label")} value={queue} options={options} onChange={onQueueChange} className="shrink-0" />;
}

export function ReportedContentTypeSwitch({ type, targets, onTypeChange }: TypeProps) {
  const { t } = useTranslation("admin");
  const labelId = useId();
  const options = useTypeOptions(targets);

  return (
    <div className="flex shrink-0 flex-col items-start gap-1">
      <span id={labelId} className={REFERENCE_FILTER_LABEL_CLASS}>
        {t("reportedContent.type")}
      </span>
      <SegmentedControl value={type} options={options} onValueChange={onTypeChange} ariaLabelledBy={labelId} />
    </div>
  );
}

export function ReportedContentMobileFilterRail({ queue, openCount, onQueueChange, type, targets, onTypeChange }: QueueProps & TypeProps) {
  const { t } = useTranslation(["admin", "common"]);
  const queueOptions = useQueueOptions(openCount);
  const typeOptions = useTypeOptions(targets);
  const statusLabel = t("common:labels.status");
  const typeLabel = t("admin:reportedContent.type");

  return (
    <div role="group" aria-label={t("common:labels.filters")} className="flex items-center gap-1.5">
      <MobileFilterChip active={queue === "resolved"} icon={FilterIcon} label={statusLabel}>
        <MobileFilterPanelTitle>{statusLabel}</MobileFilterPanelTitle>
        <MobileFilterOptions label={statusLabel} value={queue} options={queueOptions} onChange={onQueueChange} />
      </MobileFilterChip>
      <MobileFilterChip active={type !== "all"} icon={Flag02Icon} label={typeLabel}>
        <MobileFilterPanelTitle>{typeLabel}</MobileFilterPanelTitle>
        <MobileFilterOptions label={typeLabel} value={type} options={typeOptions} onChange={onTypeChange} />
      </MobileFilterChip>
    </div>
  );
}
