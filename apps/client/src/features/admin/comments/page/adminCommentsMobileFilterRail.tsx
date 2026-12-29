import { FilterIcon, UserGroupIcon } from "@hugeicons/core-free-icons";
import { useTranslation } from "react-i18next";

import { COMMENT_SEARCH_MAX_LENGTH } from "../api";
import { type AdminCommentsFilterProps, useQueueOptions } from "./adminCommentsFilters";
import { MobileFilterChip, MobileFilterPanelTitle } from "@/components/ui/mobile-filter-chip";
import { MobileFilterOptions } from "@/features/admin/reference/components/shared/mobileFilterOptions";
import { MobileClearFiltersButton, MobileSearchChip } from "@/features/admin/reference/components/shared/recordListPrimitives";
import { UserPicker } from "@/features/admin/users/picker/userPicker";

export function AdminCommentsMobileFilterRail({
  queue,
  pendingCount,
  searchText,
  authorIds,
  activeFilterCount,
  onQueueChange,
  onSearchTextChange,
  onAuthorIdsChange,
  onClearFilters,
}: AdminCommentsFilterProps) {
  const { t } = useTranslation(["admin", "common"]);
  const queueOptions = useQueueOptions(pendingCount);
  const statusLabel = t("common:labels.status");
  const authorLabel = t("common:labels.author");

  return (
    <div role="group" aria-label={t("common:labels.filters")} className="flex items-center gap-1.5">
      <MobileSearchChip
        value={searchText}
        onChange={onSearchTextChange}
        placeholder={t("admin:comments.searchPlaceholder")}
        maxLength={COMMENT_SEARCH_MAX_LENGTH}
      />

      <MobileFilterChip active={queue !== "all"} icon={FilterIcon} label={statusLabel}>
        <MobileFilterPanelTitle>{statusLabel}</MobileFilterPanelTitle>
        <MobileFilterOptions label={statusLabel} value={queue} options={queueOptions} onChange={onQueueChange} />
      </MobileFilterChip>

      <MobileFilterChip active={authorIds.length > 0} count={authorIds.length} icon={UserGroupIcon} label={authorLabel} contentClassName="gap-0 p-0">
        <div className="px-2 pt-2.5">
          <MobileFilterPanelTitle>{authorLabel}</MobileFilterPanelTitle>
        </div>
        <UserPicker selectedUserIds={authorIds} onSelectionChange={onAuthorIdsChange} />
      </MobileFilterChip>

      {activeFilterCount > 0 ? <MobileClearFiltersButton onClick={onClearFilters} /> : null}
    </div>
  );
}
