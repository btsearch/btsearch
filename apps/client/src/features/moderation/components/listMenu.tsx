import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { useSignInGate } from "../useSignInGate";
import { useVisibilityActions } from "../useVisibilityActions";
import { ContentMenu } from "./contentMenu";
import { ReportDialog } from "./reportDialog";
import { listKeys } from "@/features/lists/api";

export function ListMenu({ listId }: { listId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { withAccount, signInDialog } = useSignInGate();
  const { hideMutation } = useVisibilityActions();
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isReported, setIsReported] = useState(false);

  function leaveList() {
    void navigate({ to: "/" }).then(() => queryClient.removeQueries({ queryKey: listKeys.list(listId) }));
  }

  function changeReportOpen(isOpen: boolean) {
    setIsReportOpen(isOpen);
    if (!isOpen && isReported) leaveList();
  }

  return (
    <>
      <ContentMenu
        type="list"
        size="icon-xs"
        disabled={hideMutation.isPending}
        onReport={() => withAccount(() => setIsReportOpen(true))}
        onHide={() => withAccount(() => hideMutation.mutate({ type: "list", id: listId }, { onSuccess: leaveList }))}
      />
      <ReportDialog item={{ type: "list", id: listId }} open={isReportOpen} onOpenChange={changeReportOpen} onSent={() => setIsReported(true)} />
      {signInDialog}
    </>
  );
}
