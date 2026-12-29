import { REPORT_NOTE_MAX_LENGTH, REPORT_REASONS, type ReportReason, type ReportTarget } from "@openbts/shared/contract";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { type UserIdentity, refreshVisibleContent, sendReport } from "../api";
import { useUserLabel } from "../userLabel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { showApiError } from "@/lib/api";
import { NO_AUTOFILL_PROPS } from "@/lib/autofill";

const REPORT_MUTATION_KEY = ["moderation", "report"];

type ReportedItem = { type: ReportTarget; id: string };

type ReportFormProps = {
  item: ReportedItem;
  onCancel: () => void;
  onSent: () => void;
};

type ReportSentProps = {
  item: ReportedItem;
  author: UserIdentity | null;
  onBlock?: () => void;
  onClose: () => void;
};

type ReportDialogProps = {
  item: ReportedItem;
  author?: UserIdentity | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent?: () => void;
  onBlock?: () => void;
};

function isReportReason(value: unknown): value is ReportReason {
  return REPORT_REASONS.some((reason) => reason === value);
}

function ReportForm({ item, onCancel, onSent }: ReportFormProps) {
  const { t } = useTranslation(["moderation", "common"]);
  const queryClient = useQueryClient();
  const reasonTitleId = useId();
  const noteId = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const reportMutation = useMutation({
    mutationKey: REPORT_MUTATION_KEY,
    mutationFn: sendReport,
    onSuccess: () => {
      onSent();
      if (item.type === "comment" || item.type === "list") void refreshVisibleContent(queryClient);
    },
    onError: showApiError,
  });

  const trimmedNote = note.trim();
  const isNoteRequired = reason === "other";
  const canSend = reason !== null && (!isNoteRequired || trimmedNote !== "") && !reportMutation.isPending;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!canSend) return;
    reportMutation.mutate({ targetType: item.type, targetId: item.id, reason, note: trimmedNote || null });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{t(`report.${item.type}`)}</DialogTitle>
        <DialogDescription>{t("report.description")}</DialogDescription>
      </DialogHeader>
      <div>
        <FieldTitle id={reasonTitleId} className="mb-1">
          {t("report.reason")}
        </FieldTitle>
        <RadioGroup
          value={reason}
          onValueChange={(value) => {
            if (isReportReason(value)) setReason(value);
          }}
          aria-labelledby={reasonTitleId}
          disabled={reportMutation.isPending}
          className="gap-0"
        >
          {REPORT_REASONS.map((value) => (
            <label key={value} className="-mx-2 flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.75 text-sm leading-5 hover:bg-muted/60">
              <RadioGroupItem value={value} className="cursor-pointer" />
              {t(`reasons.${value}`)}
            </label>
          ))}
        </RadioGroup>
      </div>
      <Field>
        <FieldLabel htmlFor={noteId}>{isNoteRequired ? t("report.note") : t("report.noteOptional")}</FieldLabel>
        <Textarea
          {...NO_AUTOFILL_PROPS}
          id={noteId}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={t(`report.notePlaceholder.${item.type}`)}
          maxLength={REPORT_NOTE_MAX_LENGTH}
          required={isNoteRequired}
          disabled={reportMutation.isPending}
          className="max-h-40 min-h-16 resize-none"
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" className="cursor-pointer" disabled={reportMutation.isPending} onClick={onCancel}>
          {t("common:actions.cancel")}
        </Button>
        <Button type="submit" className="cursor-pointer" disabled={!canSend}>
          {reportMutation.isPending ? <Spinner /> : null}
          {t("common:actions.submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ReportSent({ item, author, onBlock, onClose }: ReportSentProps) {
  const { t } = useTranslation(["moderation", "common"]);
  const authorLabel = useUserLabel(author);
  const canBlock = author !== null && onBlock !== undefined;

  return (
    <>
      <DialogHeader role="status">
        <DialogTitle>{t("sent.title")}</DialogTitle>
        <DialogDescription>{canBlock ? t("sent.commentWithBlock", { user: authorLabel }) : t(`sent.${item.type}`)}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        {canBlock ? (
          <Button type="button" variant="outline" className="cursor-pointer" onClick={onBlock}>
            {t("block.action")}
          </Button>
        ) : null}
        <Button type="button" className="cursor-pointer" onClick={onClose}>
          {t("common:actions.done")}
        </Button>
      </DialogFooter>
    </>
  );
}

function ReportSteps({ item, author, onSent, onBlock, onClose }: ReportSentProps & { onSent?: () => void }) {
  const [isSent, setIsSent] = useState(false);

  function finishSend() {
    setIsSent(true);
    onSent?.();
  }

  if (isSent) return <ReportSent item={item} author={author} onBlock={onBlock} onClose={onClose} />;
  return <ReportForm item={item} onCancel={onClose} onSent={finishSend} />;
}

export function ReportDialog({ item, author = null, open, onOpenChange, onSent, onBlock }: ReportDialogProps) {
  const isSending = useIsMutating({ mutationKey: REPORT_MUTATION_KEY }) > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSending) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <ReportSteps item={item} author={author} onSent={onSent} onBlock={onBlock} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
