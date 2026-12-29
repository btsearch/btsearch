import { useState } from "react";

import { AuthDialog } from "@/components/auth/authDialog";
import { authClient } from "@/lib/auth/client";

export function useSignInGate() {
  const { data: session } = authClient.useSession();
  const [isSignInOpen, setIsSignInOpen] = useState(false);

  function withAccount(action: () => void) {
    if (session?.user) action();
    else setIsSignInOpen(true);
  }

  return { withAccount, signInDialog: <AuthDialog open={isSignInOpen} onOpenChange={setIsSignInOpen} /> };
}
