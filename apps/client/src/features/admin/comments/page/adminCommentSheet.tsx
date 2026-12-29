import { Delete02Icon, Edit01Icon, Tick02Icon, Undo02Icon } from "@hugeicons/core-free-icons";
import type { Comment } from "@openbts/shared/contract";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { COMMENT_TEXT_MAX_LENGTH } from "../api";
import { CommentBlock } from "../components/commentBlock";
import { CommentStatusBadge } from "../components/commentStatusBadge";
import { SheetAction } from "../components/sheetAction";
import { StationSummary } from "../components/stationSummary";
import { isCommentWritePending } from "../mutations";
import { useAdminCommentActions } from "./adminCommentActions";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useOpeningCount } from "@/features/admin/reference/components/shared/useOpeningCount";
import { NO_AUTOFILL_PROPS } from "@/lib/autofill";
import { formatFullDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type AdminCommentSheetProps = {
  comment: Comment | null;
  open: boolean;
  startsEditing: boolean;
  isMobile: boolean;
  onOpenChange: (open: boolean) => void;
  onSaveText: (comment: Comment, content: string, onSaved: () => void) => void;
  onStationOpen: (comment: Comment) => void;
};

type CommentSheetBodyProps = Pick<AdminCommentSheetProps, "startsEditing" | "onSaveText" | "onStationOpen"> & {
  comment: Comment;
  popupRef: RefObject<HTMLDivElement | null>;
  textRef: RefObject<HTMLTextAreaElement | null>;
};

function keepFocusInSheet(popup: HTMLElement | null) {
  const focused = document.activeElement;
  if (popup !== null && (focused === null || focused === document.body || popup.contains(focused))) popup.focus();
}

function CommentSheetBody({ comment, startsEditing, popupRef, textRef, onSaveText, onStationOpen }: CommentSheetBodyProps) {
  const { t } = useTranslation(["admin", "common"]);
  const { lookups, pendingWrite, onApprove, onSendBack, onDelete } = useAdminCommentActions();
  const [draft, setDraft] = useState<string | null>(startsEditing ? comment.content : null);
  const isLocked = pendingWrite !== null;
  const editLabel = t("common:actions.edit");
  const stationSummary =
    comment.station === undefined ? null : <StationSummary station={comment.station} lookups={lookups} onOpen={() => onStationOpen(comment)} />;

  function startEditing() {
    setDraft(comment.content);
  }

  function stopEditing() {
    setDraft(null);
    keepFocusInSheet(popupRef.current);
  }

  if (draft !== null) {
    const typedText = draft.trim();
    const canSave = typedText !== "" && typedText !== comment.content.trim() && !isLocked;

    return (
      <>
        <div className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
          <CommentBlock
            comment={comment}
            body={
              <div className="mt-1.5">
                <Textarea
                  {...NO_AUTOFILL_PROPS}
                  ref={textRef}
                  autoFocus
                  value={draft}
                  onChange={(event) => setDraft(event.currentTarget.value)}
                  maxLength={COMMENT_TEXT_MAX_LENGTH}
                  readOnly={isLocked}
                  aria-label={t("admin:comments.sheet.textLabel")}
                  className="min-h-32 resize-none"
                />
                <div className="mt-1 text-right text-xs tabular-nums text-muted-foreground">
                  {draft.length} / {COMMENT_TEXT_MAX_LENGTH}
                </div>
              </div>
            }
          />
          {stationSummary}
        </div>
        <SheetFooter className="flex-row items-center justify-end border-t bg-muted/50">
          <SheetAction key="cancel" label={t("common:actions.cancel")} isDisabled={isLocked} onClick={stopEditing} />
          <SheetAction
            key="save"
            label={t("common:actions.save")}
            variant="default"
            isBusy={isCommentWritePending(pendingWrite, comment, "edit")}
            isDisabled={!canSave}
            onClick={() => onSaveText(comment, draft, stopEditing)}
          />
        </SheetFooter>
      </>
    );
  }

  return (
    <>
      <div className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
        <CommentBlock comment={comment} />
        {stationSummary}
      </div>
      <SheetFooter className="flex-row flex-wrap items-center border-t bg-muted/50">
        <SheetAction
          key="delete"
          label={t("common:actions.delete")}
          icon={Delete02Icon}
          variant="destructive"
          isBusy={isCommentWritePending(pendingWrite, comment, "delete")}
          isDisabled={isLocked}
          onClick={() => onDelete(comment)}
        />
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {comment.status === "pending" ? (
            <>
              <SheetAction label={editLabel} icon={Edit01Icon} isDisabled={isLocked} onClick={startEditing} />
              <SheetAction
                label={t("common:actions.approve")}
                icon={Tick02Icon}
                variant="default"
                isBusy={isCommentWritePending(pendingWrite, comment, "approve")}
                isDisabled={isLocked}
                onClick={() => onApprove(comment)}
              />
            </>
          ) : (
            <>
              <SheetAction
                label={t("admin:comments.sendBack")}
                icon={Undo02Icon}
                isBusy={isCommentWritePending(pendingWrite, comment, "sendBack")}
                isDisabled={isLocked}
                onClick={() => onSendBack(comment)}
              />
              <SheetAction label={editLabel} icon={Edit01Icon} isDisabled={isLocked} onClick={startEditing} />
            </>
          )}
        </div>
      </SheetFooter>
    </>
  );
}

export function AdminCommentSheet({ comment, open, startsEditing, isMobile, onOpenChange, onSaveText, onStationOpen }: AdminCommentSheetProps) {
  const { t, i18n } = useTranslation("admin");
  const popupRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const openingCount = useOpeningCount(open);

  return (
    <Sheet open={open && comment !== null} onOpenChange={onOpenChange}>
      <SheetContent
        ref={popupRef}
        initialFocus={startsEditing ? textRef : popupRef}
        side={isMobile ? "bottom" : "right"}
        className={cn("overflow-hidden outline-none", isMobile ? "max-h-[85dvh]" : "w-full! max-w-xl!")}
      >
        {comment === null ? null : (
          <>
            <SheetHeader>
              <div className="flex items-center gap-2">
                <SheetTitle>{t("admin:comments.sheet.title")}</SheetTitle>
                <CommentStatusBadge status={comment.status} />
              </div>
              <SheetDescription>{formatFullDate(comment.createdAt, i18n.language)}</SheetDescription>
            </SheetHeader>
            <CommentSheetBody
              key={`${openingCount}:${comment.id}`}
              comment={comment}
              startsEditing={startsEditing}
              popupRef={popupRef}
              textRef={textRef}
              onSaveText={onSaveText}
              onStationOpen={onStationOpen}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
