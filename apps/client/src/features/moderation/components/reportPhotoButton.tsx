import { Flag02Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useSignInGate } from "../useSignInGate";
import { ReportDialog } from "./reportDialog";
import { LightboxToolbarButton } from "@/components/lightbox";
import { authClient } from "@/lib/auth/client";

export function ReportPhotoButton({ photoId, authorId }: { photoId: string; authorId: string | null }) {
  const { t } = useTranslation("moderation");
  const { data: session } = authClient.useSession();
  const { withAccount, signInDialog } = useSignInGate();
  const [isReportOpen, setIsReportOpen] = useState(false);

  if (authorId === session?.user.id) return null;

  return (
    <>
      <LightboxToolbarButton label={t("report.photo")} icon={Flag02Icon} onClick={() => withAccount(() => setIsReportOpen(true))} />
      <ReportDialog item={{ type: "photo", id: photoId }} open={isReportOpen} onOpenChange={setIsReportOpen} />
      {signInDialog}
    </>
  );
}
