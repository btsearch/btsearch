import { Delete02Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import type { ReportedContent } from "@openbts/shared/contract";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { RemoveContentDialog } from "../components/removeContentDialog";
import { ReportedItemBadge } from "../components/reportedItemBadge";
import { ReportList } from "../components/reportList";
import type { ReportDecision, Resolution } from "../mutations";
import { reportedContentQueryOptions } from "../queries";
import { getReportedItemTitle } from "../reportedItem";
import { UserAvatar } from "@/components/app/userAvatar";
import { Lightbox } from "@/components/lightbox";
import { buttonVariants } from "@/components/ui/button";
import { RelativeTime } from "@/components/ui/relative-time";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ImageThumbnails } from "@/features/admin/comments/components/imageThumbnails";
import { SheetAction } from "@/features/admin/comments/components/sheetAction";
import { StationSummary } from "@/features/admin/comments/components/stationSummary";
import { getPickerUserHandle, getPickerUserName, toPickerAvatarUser } from "@/features/admin/users/picker/pickerUser";
import type { MapLookups } from "@/features/map/data/mapLookups";
import { UserLink } from "@/features/user-profile/components/userLink";
import { authClient } from "@/lib/auth/client";
import { formatFullDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type SheetBodyProps = {
  item: ReportedContent;
  isSheetOpen: boolean;
  isAdmin: boolean;
  lookups: MapLookups | undefined;
  pending: Resolution | null;
  onDecide: (item: ReportedContent, decision: ReportDecision) => void;
  onStationOpen: (item: ReportedContent) => void;
};

type ReportedContentSheetProps = Omit<SheetBodyProps, "item" | "isSheetOpen"> & {
  item: ReportedContent | null;
  open: boolean;
  isMobile: boolean;
  onOpenChange: (open: boolean) => void;
};

const OUTLINE_LINK_CLASS = buttonVariants({ variant: "outline", size: "sm" });

function ReportedItemContent({ item, isAdmin }: { item: ReportedContent; isAdmin: boolean }) {
  const { t } = useTranslation("admin");
  const { author, images, targetId, targetType } = item;
  const title = getReportedItemTitle(item, t);
  const authorHandle = author === null ? null : getPickerUserHandle(author);
  const thumbnails = images.map((url) => ({ id: url, url }));
  const slides = images.map((url) => ({ key: url, src: url, alt: title }));

  return (
    <section className="rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        {author === null ? (
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">{t("measurements.deletedAccount")}</p>
        ) : (
          <div className="flex min-w-0 flex-[1_1_180px] items-center gap-2.5">
            <UserAvatar user={toPickerAvatarUser(author)} className="size-8" />
            <div className="min-w-0">
              <UserLink user={author} className="block w-fit max-w-full truncate text-sm font-medium">
                {getPickerUserName(author) ?? t("measurements.deletedAccount")}
              </UserLink>
              {authorHandle === null ? null : <p className="truncate text-xs text-muted-foreground">{authorHandle}</p>}
            </div>
          </div>
        )}
        <div className="flex shrink-0 gap-2">
          {targetType === "list" && targetId !== null ? (
            <Link to="/lists/$uuid" params={{ uuid: targetId }} className={OUTLINE_LINK_CLASS}>
              {t("reportedContent.sheet.openList")}
            </Link>
          ) : null}
          {isAdmin && author !== null ? (
            <Link to="/admin/users/$id" params={{ id: author.id }} className={OUTLINE_LINK_CLASS}>
              {t("reportedContent.sheet.openAccount")}
            </Link>
          ) : null}
        </div>
      </div>
      {item.excerpt === null ? null : <p className="mt-2.5 text-sm whitespace-pre-wrap wrap-anywhere">{item.excerpt}</p>}
      <ImageThumbnails images={thumbnails} renderLightbox={(lightbox) => <Lightbox slides={slides} {...lightbox} />} className="mt-2.5" />
    </section>
  );
}

function ResolvedNote({ item }: { item: ReportedContent }) {
  const { t, i18n } = useTranslation("admin");
  const { resolvedAt, resolvedBy } = item;
  if (resolvedAt === null) return null;

  return (
    <p className="text-sm text-muted-foreground">
      {t("reportedContent.sheet.resolved", {
        name: (resolvedBy === null ? null : getPickerUserName(resolvedBy)) ?? t("measurements.deletedAccount"),
        date: formatFullDate(resolvedAt, i18n.language),
      })}
    </p>
  );
}

function ReportedContentSheetBody({ item: listedItem, isSheetOpen, isAdmin, lookups, pending, onDecide, onStationOpen }: SheetBodyProps) {
  const { t } = useTranslation("admin");
  const { data: session } = authClient.useSession();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const detailQuery = useQuery(reportedContentQueryOptions(listedItem.id));
  const item = detailQuery.data ?? listedItem;
  const texts = `reportedContent.targets.${item.targetType}` as const;
  const isLocked = pending !== null;
  const pendingDecision = pending?.item.id === item.id ? pending.decision : null;

  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-2">
          <SheetTitle>{t(`${texts}.sheetTitle`)}</SheetTitle>
          <ReportedItemBadge item={item} />
        </div>
        <SheetDescription>
          {t("reportedContent.sheet.firstReported")} <RelativeTime date={item.createdAt} />
        </SheetDescription>
      </SheetHeader>
      <div className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
        <ReportedItemContent item={item} isAdmin={isAdmin} />
        {item.station === null ? null : <StationSummary station={item.station} lookups={lookups} onOpen={() => onStationOpen(item)} />}
        <ReportList
          targetType={item.targetType}
          reports={detailQuery.data?.reports}
          reportCount={item.reportCount}
          hasFailed={detailQuery.isError}
          isRetrying={detailQuery.isFetching}
          isAboutViewer={item.author !== null && item.author.id === session?.user.id}
          onRetry={detailQuery.refetch}
        />
        <ResolvedNote item={item} />
      </div>
      {item.status === "open" ? (
        <SheetFooter className="flex-row flex-wrap items-center border-t bg-muted/50">
          <SheetAction
            label={t(`${texts}.remove`)}
            icon={Delete02Icon}
            variant="destructive"
            isDisabled={isLocked}
            onClick={() => setIsConfirmOpen(true)}
          />
          <div className="ml-auto">
            <SheetAction
              label={t(`${texts}.keep`)}
              icon={Tick02Icon}
              isBusy={pendingDecision === "kept"}
              isDisabled={isLocked}
              onClick={() => onDecide(item, "kept")}
            />
          </div>
        </SheetFooter>
      ) : null}
      <RemoveContentDialog
        item={item}
        open={isConfirmOpen && isSheetOpen && item.status === "open"}
        isRemoving={pendingDecision === "removed"}
        onOpenChange={setIsConfirmOpen}
        onConfirm={() => onDecide(item, "removed")}
      />
    </>
  );
}

export function ReportedContentSheet({ item, open, isMobile, onOpenChange, ...bodyProps }: ReportedContentSheetProps) {
  const popupRef = useRef<HTMLDivElement>(null);

  return (
    <Sheet open={open && item !== null} onOpenChange={onOpenChange}>
      <SheetContent
        ref={popupRef}
        initialFocus={popupRef}
        side={isMobile ? "bottom" : "right"}
        className={cn("overflow-hidden outline-none", isMobile ? "max-h-[85dvh]" : "w-full! max-w-xl!")}
      >
        {item === null ? null : <ReportedContentSheetBody key={item.id} item={item} isSheetOpen={open} {...bodyProps} />}
      </SheetContent>
    </Sheet>
  );
}
