import { GitBranchIcon, Login01Icon, Settings02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import React, { type ComponentProps, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { AccountUser } from "./accountMenu";
import { NavLists } from "./navLists";
import { NavMain, PageSectionList } from "./navMain";
import { NavUser, NavUserSkeleton } from "./navUser";
import { AuthDialog } from "@/components/auth/authDialog";
import { LanguageSwitcher } from "@/components/preferences/languageSwitcher";
import { ThemeToggle } from "@/components/preferences/themeToggle";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { usePageSectionsList } from "@/contexts/pageSections";
import { useReferenceAccess } from "@/features/admin/reference/access/useReferenceAccess";
import { GoogleAd } from "@/features/ads/components/googleAd";
import { countriesQueryOptions } from "@/features/shared/lookups";
import { useSettings } from "@/hooks/useSettings";
import { useWindowControlsOverlay } from "@/hooks/useWindowControlsOverlay";
import { APP_NAME } from "@/lib/api";
import { authClient } from "@/lib/auth/client";
import { adminNavConfig, authNavConfig, infoNavConfig, navMainConfig, translateAdminNav, translateNav } from "@/lib/navConfig";
import { cn } from "@/lib/utils";

function SidebarAccountItem({ user, isPending, onSignIn }: { user: AccountUser | undefined; isPending: boolean; onSignIn: () => void }) {
  const { t } = useTranslation("nav");
  if (isPending) return <NavUserSkeleton />;
  if (user) return <NavUser user={user} />;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton size="lg" onClick={onSignIn} className="cursor-pointer">
        <div className="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
          <HugeiconsIcon icon={Login01Icon} className="size-4" />
        </div>
        <div className="grid flex-1 text-left text-sm leading-tight">
          <span className="truncate font-semibold">{t("common:actions.signIn")}</span>
          <span className="truncate text-xs text-muted-foreground">{t("auth.signInHint", "Access your account")}</span>
        </div>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar(props: ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation("nav");
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const { data: session, isPending } = authClient.useSession();
  const { data: settings } = useSettings();
  const { canOpenCountries } = useReferenceAccess();
  const { data: countries } = useQuery(countriesQueryOptions());
  const { visible: isWCO, isMacOS } = useWindowControlsOverlay();

  const navItems = useMemo(() => translateNav(navMainConfig, t, countries), [t, countries]);
  const infoNavItems = useMemo(() => translateNav(infoNavConfig, t), [t]);
  const showAuth = !!(session?.user && settings?.features.submissions);
  const authNavItems = useMemo(() => (showAuth ? translateNav(authNavConfig, t) : []), [t, showAuth]);
  const userRole = session?.user?.role as string | undefined;
  const adminNavItems = useMemo(
    () => translateAdminNav(adminNavConfig, t, userRole, settings, canOpenCountries),
    [userRole, t, settings, canOpenCountries],
  );

  const pathname = useLocation({ select: (location) => location.pathname });
  const pageSections = usePageSectionsList();
  const isSettingsPage = pathname === "/settings";
  const isGuest = !isPending && !session?.user;

  return (
    <Sidebar variant="inset" collapsible="icon" {...props}>
      {isWCO && isMacOS ? (
        <SidebarHeader
          style={{ height: "env(titlebar-area-height, 3rem)", WebkitAppRegion: "drag", appRegion: "drag" } as React.CSSProperties}
          className="flex items-center justify-center"
        >
          <img
            src="/btsearch.webp"
            alt={APP_NAME}
            width={185}
            height={65}
            className="h-10 w-auto object-contain dark:invert pointer-events-none group-data-[collapsible=icon]:hidden"
          />
          <img
            src="/btsearch_transparent.webp"
            alt={APP_NAME}
            width={1024}
            height={1024}
            className="hidden h-8 w-auto object-contain dark:invert pointer-events-none group-data-[collapsible=icon]:block"
          />
        </SidebarHeader>
      ) : !isWCO ? (
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" render={<Link to="/" />} className="justify-center">
                <img
                  src="/btsearch.webp"
                  alt={APP_NAME}
                  width={185}
                  height={65}
                  className="h-10 w-auto object-contain dark:invert group-data-[collapsible=icon]:hidden"
                />
                <img
                  src="/btsearch_transparent.webp"
                  alt={APP_NAME}
                  width={1024}
                  height={1024}
                  className="hidden h-8 w-auto object-contain dark:invert group-data-[collapsible=icon]:block"
                />
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
      ) : null}
      <SidebarContent>
        <NavMain items={navItems} />
        {authNavItems.length > 0 && <NavMain items={authNavItems} />}
        {session?.user && settings?.features.lists && <NavLists />}
        {adminNavItems.length > 0 && <NavMain items={adminNavItems} />}
        <NavMain items={infoNavItems} />
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to="/settings" />} isActive={isSettingsPage} tooltip={t("items.settings")}>
              <HugeiconsIcon icon={Settings02Icon} />
              <span>{t("items.settings")}</span>
            </SidebarMenuButton>
            {isSettingsPage && pageSections.length > 0 ? (
              <div className="group-data-[collapsible=icon]:hidden">
                <PageSectionList sections={pageSections} />
              </div>
            ) : null}
          </SidebarMenuItem>
          {isGuest ? (
            <SidebarMenuItem className="group-data-[collapsible=icon]:hidden">
              <div className="grid grid-cols-2 gap-1">
                <ThemeToggle />
                <LanguageSwitcher />
              </div>
            </SidebarMenuItem>
          ) : null}
          <SidebarAccountItem user={session?.user} isPending={isPending} onSignIn={() => setAuthDialogOpen(true)} />
          <SidebarMenuItem className="group-data-[collapsible=icon]:hidden [@media(max-height:40rem)]:hidden">
            <GoogleAd key={pathname} adSlot="4992722827" adFormat="rectangle" className="w-full" slotClassName="h-62.5" />
          </SidebarMenuItem>
          {isGuest ? (
            <SidebarMenuItem className="group-data-[collapsible=icon]:hidden">
              <div className="flex items-center justify-between px-2 py-1 text-[10px] text-muted-foreground">
                {(import.meta.env.VITE_GIT_COMMIT || import.meta.env.VITE_APP_VERSION) && (
                  <div
                    className="flex items-center gap-1.5 min-w-0"
                    title={[import.meta.env.VITE_GIT_COMMIT, import.meta.env.VITE_APP_VERSION && `v${import.meta.env.VITE_APP_VERSION}`]
                      .filter(Boolean)
                      .join(" · ")}
                  >
                    <HugeiconsIcon icon={GitBranchIcon} className="size-3 shrink-0" />
                    <span className="truncate">
                      {import.meta.env.VITE_GIT_COMMIT && (
                        <a
                          href={`https://github.com/btsearch/btsearch/commit/${import.meta.env.VITE_GIT_COMMIT}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-primary hover:underline"
                        >
                          {import.meta.env.VITE_GIT_COMMIT}
                        </a>
                      )}
                      {import.meta.env.VITE_APP_VERSION && (
                        <span className="text-muted-foreground">
                          {import.meta.env.VITE_GIT_COMMIT ? " " : ""}(v{import.meta.env.VITE_APP_VERSION})
                        </span>
                      )}
                    </span>
                  </div>
                )}
                <Link to="/changelog" className={cn("shrink-0 hover:underline p-2 -m-2", pathname === "/changelog" && "text-foreground")}>
                  {t("items.changelog")}
                </Link>
              </div>
            </SidebarMenuItem>
          ) : null}
        </SidebarMenu>
      </SidebarFooter>
      <AuthDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} />
    </Sidebar>
  );
}
