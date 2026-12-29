import type { UserProfile } from "@openbts/shared/contract";
import { useState } from "react";

import { useSignInGate } from "../useSignInGate";
import { BlockUserDialog } from "./blockUserDialog";
import { ContentMenu } from "./contentMenu";
import { ReportDialog } from "./reportDialog";

export function ProfileMenu({ profile }: { profile: Pick<UserProfile, "id" | "username" | "name" | "isBlocked"> }) {
  const { withAccount, signInDialog } = useSignInGate();
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isBlockOpen, setIsBlockOpen] = useState(false);

  return (
    <>
      {profile.isBlocked ? null : (
        <ContentMenu type="user" onReport={() => withAccount(() => setIsReportOpen(true))} onBlock={() => withAccount(() => setIsBlockOpen(true))} />
      )}
      <ReportDialog item={{ type: "user", id: profile.id }} open={isReportOpen} onOpenChange={setIsReportOpen} />
      <BlockUserDialog user={profile} open={isBlockOpen} onOpenChange={setIsBlockOpen} />
      {signInDialog}
    </>
  );
}
