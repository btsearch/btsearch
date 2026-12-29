import { Message01Icon, TaskDaily01Icon, UserBlock01Icon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import type { BlockedUser, HiddenContent } from "@openbts/shared/contract";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { SETTINGS_SECTION_IDS } from "../sections";
import type { SettingsUser } from "./identityBanner";
import {
  SETTINGS_TWO_COLUMN_CLASS,
  SettingsCard,
  SettingsCardHeader,
  SettingsIconTile,
  SettingsRow,
  SettingsRowError,
  SettingsRowSkeleton,
  SettingsSection,
} from "./settingsPrimitives";
import { UserAvatar } from "@/components/app/userAvatar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { blockedUsersQueryOptions, hiddenContentQueryOptions } from "@/features/moderation/api";
import { useUserLabel } from "@/features/moderation/userLabel";
import { useVisibilityActions } from "@/features/moderation/useVisibilityActions";
import { operatorsQueryOptions } from "@/features/shared/lookups";
import { getStationNumber } from "@/features/station-details/station/utils/stations";
import { formatShortDate } from "@/lib/format";

type RowActionProps = {
  label: string;
  isBusy: boolean;
  isDisabled: boolean;
  onClick: () => void;
};

type HiddenContentRowProps = {
  content: HiddenContent;
  operatorName: string | undefined;
  action: ReactNode;
};

function RowAction({ label, isBusy, isDisabled, onClick }: RowActionProps) {
  return (
    <Button type="button" variant="outline" size="sm" className="cursor-pointer" disabled={isDisabled} onClick={onClick}>
      {isBusy ? <Spinner /> : null}
      {label}
    </Button>
  );
}

function RowTitle({ children }: { children: string }) {
  return (
    <span className="line-clamp-1 wrap-anywhere" title={children}>
      {children}
    </span>
  );
}

function BlockedUserRow({ blockedUser, action }: { blockedUser: BlockedUser; action: ReactNode }) {
  const { t, i18n } = useTranslation("moderation");
  const { user, blockedAt } = blockedUser;
  const label = useUserLabel(user);

  return (
    <SettingsRow
      media={<UserAvatar user={{ name: user.username ?? label, image: user.image }} className="size-8 shrink-0" />}
      title={<RowTitle>{label}</RowTitle>}
      description={t("privacy.since", { date: formatShortDate(blockedAt, i18n.language) })}
    >
      {action}
    </SettingsRow>
  );
}

function HiddenContentRow({ content, operatorName, action }: HiddenContentRowProps) {
  const { t } = useTranslation("moderation");
  const isComment = content.targetType === "comment";
  const station = content.station === null ? "" : [operatorName, getStationNumber(content.station)].filter(Boolean).join(" ");
  const description = isComment && station !== "" ? t("privacy.commentOn", { station }) : t(`privacy.type.${content.targetType}`);

  return (
    <SettingsRow
      media={<SettingsIconTile icon={isComment ? Message01Icon : TaskDaily01Icon} />}
      title={<RowTitle>{content.excerpt}</RowTitle>}
      description={description}
    >
      {action}
    </SettingsRow>
  );
}

function BlockedUsersCard({ userId }: { userId: string }) {
  const { t } = useTranslation("moderation");
  const { data: blockedUsers, isPending, isFetching, refetch } = useQuery(blockedUsersQueryOptions(userId));
  const { unblockMutation } = useVisibilityActions();

  let rows: ReactNode;
  if (blockedUsers === undefined) {
    rows = isPending ? (
      <SettingsRowSkeleton />
    ) : (
      <SettingsRowError title={t("privacy.blockedUsersFailed")} onRetry={() => void refetch()} isRetrying={isFetching} />
    );
  } else if (blockedUsers.length === 0) {
    rows = <SettingsRow title={t("privacy.noBlockedUsers")} description={t("privacy.noBlockedUsersHint")} />;
  } else {
    rows = blockedUsers.map((blockedUser) => (
      <BlockedUserRow
        key={blockedUser.user.id}
        blockedUser={blockedUser}
        action={
          <RowAction
            label={t("unblock")}
            isBusy={unblockMutation.isPending && unblockMutation.variables === blockedUser.user.id}
            isDisabled={unblockMutation.isPending}
            onClick={() => unblockMutation.mutate(blockedUser.user.id)}
          />
        }
      />
    ));
  }

  return (
    <SettingsCard>
      <SettingsCardHeader icon={UserBlock01Icon} title={t("privacy.blockedUsers")} description={t("privacy.blockedUsersHint")} className="border-b" />
      {rows}
    </SettingsCard>
  );
}

function HiddenContentCard({ userId }: { userId: string }) {
  const { t } = useTranslation("moderation");
  const { data: hiddenContent, isPending, isFetching, refetch } = useQuery(hiddenContentQueryOptions(userId));
  const { data: operators } = useQuery(operatorsQueryOptions({ viewerId: userId }));
  const { unhideMutation } = useVisibilityActions();
  const operatorNames = new Map(operators?.map((operator) => [operator.id, operator.name]));

  let rows: ReactNode;
  if (hiddenContent === undefined) {
    rows = isPending ? (
      <SettingsRowSkeleton />
    ) : (
      <SettingsRowError title={t("privacy.hiddenContentFailed")} onRetry={() => void refetch()} isRetrying={isFetching} />
    );
  } else if (hiddenContent.length === 0) {
    rows = <SettingsRow title={t("privacy.noHiddenContent")} description={t("privacy.noHiddenContentHint")} />;
  } else {
    rows = hiddenContent.map((content) => {
      const operatorId = content.station?.operatorId ?? null;
      const isBusy =
        unhideMutation.isPending && unhideMutation.variables.type === content.targetType && unhideMutation.variables.id === content.targetId;
      return (
        <HiddenContentRow
          key={`${content.targetType}:${content.targetId}`}
          content={content}
          operatorName={operatorId === null ? undefined : operatorNames.get(operatorId)}
          action={
            <RowAction
              label={t("show")}
              isBusy={isBusy}
              isDisabled={unhideMutation.isPending}
              onClick={() => unhideMutation.mutate({ type: content.targetType, id: content.targetId })}
            />
          }
        />
      );
    });
  }

  return (
    <SettingsCard>
      <SettingsCardHeader
        icon={ViewOffSlashIcon}
        title={t("privacy.hiddenContent")}
        description={t("privacy.hiddenContentHint")}
        className="border-b"
      />
      {rows}
    </SettingsCard>
  );
}

export function PrivacySection({ user }: { user: SettingsUser }) {
  const { t } = useTranslation("settings");

  return (
    <SettingsSection id={SETTINGS_SECTION_IDS.privacy} title={t("sections.privacy")}>
      <div className={SETTINGS_TWO_COLUMN_CLASS}>
        <BlockedUsersCard userId={user.id} />
        <HiddenContentCard userId={user.id} />
      </div>
    </SettingsSection>
  );
}
