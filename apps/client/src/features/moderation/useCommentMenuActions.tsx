import type { Comment } from "@openbts/shared/contract";
import { useState } from "react";

import { BlockUserDialog } from "./components/blockUserDialog";
import { ReportDialog } from "./components/reportDialog";
import { useSignInGate } from "./useSignInGate";
import { useVisibilityActions } from "./useVisibilityActions";

type CommentRef = Pick<Comment, "id" | "author">;

export function useCommentMenuActions() {
  const { withAccount, signInDialog } = useSignInGate();
  const { hideMutation } = useVisibilityActions();
  const [comment, setComment] = useState<CommentRef | null>(null);
  const [openDialog, setOpenDialog] = useState<"report" | "block" | null>(null);

  function openFor(target: CommentRef, dialog: "report" | "block") {
    withAccount(() => {
      setComment(target);
      setOpenDialog(dialog);
    });
  }

  function changeOpen(dialog: "report" | "block", isOpen: boolean) {
    setOpenDialog((current) => {
      if (isOpen) return dialog;
      return current === dialog ? null : current;
    });
  }

  return {
    isHiding: hideMutation.isPending,
    reportComment: (target: CommentRef) => openFor(target, "report"),
    blockAuthor: (target: CommentRef) => openFor(target, "block"),
    hideComment: (target: CommentRef) => withAccount(() => hideMutation.mutate({ type: "comment", id: target.id })),
    commentDialogs: (
      <>
        {comment === null ? null : (
          <>
            <ReportDialog
              item={{ type: "comment", id: comment.id }}
              author={comment.author}
              open={openDialog === "report"}
              onOpenChange={(isOpen) => changeOpen("report", isOpen)}
              onBlock={() => setOpenDialog("block")}
            />
            <BlockUserDialog user={comment.author} open={openDialog === "block"} onOpenChange={(isOpen) => changeOpen("block", isOpen)} />
          </>
        )}
        {signInDialog}
      </>
    ),
  };
}
