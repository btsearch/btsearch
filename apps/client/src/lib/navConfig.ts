import {
  AddCircleIcon,
  AirportTowerIcon,
  AnalyticsUpIcon,
  Building03Icon,
  Camera01Icon,
  CellularNetworkIcon,
  DashboardSquare01Icon,
  DatabaseIcon,
  DiscordIcon,
  Download04Icon,
  EarthIcon,
  FileBracesIcon,
  FileSearchIcon,
  FileSignalIcon,
  Flag02Icon,
  FullSignalIcon,
  Globe02Icon,
  InformationCircleIcon,
  Layers01Icon,
  LegalDocument01Icon,
  LegalDocument02Icon,
  Location01Icon,
  Mail01Icon,
  MapsIcon,
  Message01Icon,
  Note01Icon,
  PaintBoardIcon,
  Radar01Icon,
  Radio01Icon,
  SecurityLockIcon,
  SecurityWarningIcon,
  SentIcon,
  Settings02Icon,
  SmartPhone01Icon,
  TaskDaily01Icon,
  Upload04Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import type { Country, Settings } from "@openbts/shared/contract";

export type NavConfigItem = {
  titleKey: string;
  url: string;
  href?: string;
  icon: IconSvgElement;
  allowedRoles?: string[];
  requiresSetting?: "lists" | "submissions";
  requiresAccess?: "countries";
  requiresCapability?: "kmz" | "emf";
};

export type NavConfigSection = {
  titleKey: string;
  key: string;
  url: string;
  icon: IconSvgElement;
  items: NavConfigItem[];
};

export type TranslatedNavItem = {
  title: string;
  url: string;
  href?: string;
  icon: IconSvgElement;
  showFloatingLabel?: boolean;
};

export type TranslatedNavSection = {
  title: string;
  key: string;
  url: string;
  icon: IconSvgElement;
  items: TranslatedNavItem[];
};

type NavSettings = Pick<Settings, "features">;
type NavCountry = Pick<Country, "capabilities">;

export const navMainConfig: NavConfigSection[] = [
  {
    titleKey: "sections.stations",
    key: "stations",
    url: "#",
    icon: AirportTowerIcon,
    items: [
      { titleKey: "items.mapView", url: "/", icon: MapsIcon },
      { titleKey: "items.database", url: "/stations", icon: DatabaseIcon },
      { titleKey: "items.photos", url: "/photos", icon: Camera01Icon },
      { titleKey: "items.statistics", url: "/statistics", icon: AnalyticsUpIcon },
      { titleKey: "items.clfExport", url: "/clf-export", icon: Download04Icon },
      { titleKey: "items.kmz", url: "/kmz", icon: EarthIcon, requiresCapability: "kmz" },
      { titleKey: "items.analyzer", url: "/analyzer", icon: FileSearchIcon },
      { titleKey: "items.nsg", url: "/nsg-explorer", icon: FileSignalIcon },
      { titleKey: "items.spectrum", url: "/spectrum", icon: FullSignalIcon },
      { titleKey: "items.pem", url: "/pem-measurements", icon: Radar01Icon, requiresCapability: "emf" },
      { titleKey: "items.hunters", url: "/hunters", icon: UserGroupIcon },
    ],
  },
];

export const authNavConfig: NavConfigSection[] = [
  {
    titleKey: "sections.contribute",
    key: "contribute",
    url: "#",
    icon: AddCircleIcon,
    items: [
      { titleKey: "items.submitStation", url: "/submission", icon: AddCircleIcon },
      { titleKey: "items.mySubmissions", url: "/account/submissions", icon: SentIcon },
    ],
  },
];

export const listsNavConfig: NavConfigSection[] = [
  {
    titleKey: "sections.lists",
    key: "lists",
    url: "#",
    icon: TaskDaily01Icon,
    items: [{ titleKey: "items.viewAllLists", url: "/lists", icon: TaskDaily01Icon }],
  },
];

export const infoNavConfig: NavConfigSection[] = [
  {
    titleKey: "sections.info",
    key: "info",
    url: "#",
    icon: InformationCircleIcon,
    items: [
      { titleKey: "items.about", url: "/about", icon: InformationCircleIcon },
      { titleKey: "items.contact", url: "/contact", icon: Mail01Icon },
      { titleKey: "items.terms", url: "/terms", icon: LegalDocument01Icon },
      { titleKey: "items.privacy", url: "/privacy", icon: LegalDocument02Icon },
      { titleKey: "items.apiDocs", url: "#", href: "/api/v2/docs", icon: FileBracesIcon },
      { titleKey: "items.discord", url: "#", href: "https://discord.gg/SZETJPeayg", icon: DiscordIcon },
    ],
  },
];

export const adminNavConfig: NavConfigSection[] = [
  {
    titleKey: "sections.admin",
    key: "admin",
    url: "#",
    icon: SecurityLockIcon,
    items: [
      { titleKey: "items.dashboard", url: "/admin", allowedRoles: ["admin", "editor"], icon: DashboardSquare01Icon },
      { titleKey: "items.users", url: "/admin/users", allowedRoles: ["admin"], icon: UserGroupIcon },
      { titleKey: "items.stations", url: "/admin/stations", allowedRoles: ["admin", "editor"], icon: AirportTowerIcon },
      { titleKey: "items.locations", url: "/admin/locations", allowedRoles: ["admin", "editor"], icon: Location01Icon },
      { titleKey: "items.submissions", url: "/admin/submissions", allowedRoles: ["admin", "editor"], icon: SentIcon, requiresSetting: "submissions" },
      { titleKey: "items.observationFlags", url: "/admin/observation-flags", allowedRoles: ["admin", "editor"], icon: Flag02Icon },
      { titleKey: "items.officialImport", url: "/admin/official-import", allowedRoles: ["admin"], icon: Upload04Icon },
      { titleKey: "items.measurements", url: "/admin/measurements", allowedRoles: ["admin"], icon: SmartPhone01Icon },
      { titleKey: "items.lists", url: "/admin/lists", allowedRoles: ["admin"], icon: TaskDaily01Icon, requiresSetting: "lists" },
      { titleKey: "items.comments", url: "/admin/comments", allowedRoles: ["admin", "editor"], icon: Message01Icon },
      { titleKey: "items.reportedContent", url: "/admin/reported-content", allowedRoles: ["admin", "editor"], icon: SecurityWarningIcon },
      { titleKey: "items.auditLogs", url: "/admin/audit-logs", allowedRoles: ["admin", "editor"], icon: Note01Icon, requiresAccess: "countries" },
      { titleKey: "items.systemSettings", url: "/admin/settings", allowedRoles: ["admin"], icon: Settings02Icon },
    ],
  },
  {
    titleKey: "sections.reference",
    key: "reference",
    url: "#",
    icon: Layers01Icon,
    items: [
      { titleKey: "items.countries", url: "/admin/countries", allowedRoles: ["admin", "editor"], icon: Globe02Icon, requiresAccess: "countries" },
      { titleKey: "items.operators", url: "/admin/operators", allowedRoles: ["admin"], icon: CellularNetworkIcon },
      { titleKey: "items.brands", url: "/admin/brands", allowedRoles: ["admin"], icon: PaintBoardIcon },
      { titleKey: "items.bands", url: "/admin/bands", allowedRoles: ["admin"], icon: Radio01Icon },
      { titleKey: "items.structureOwners", url: "/admin/structure-owners", allowedRoles: ["admin"], icon: Building03Icon },
    ],
  },
];

function hasRequiredCapability(item: NavConfigItem, countries: readonly NavCountry[] | undefined): boolean {
  const capability = item.requiresCapability;
  if (capability === undefined || countries === undefined) return true;
  return countries.some((country) => country.capabilities[capability]);
}

export function translateNav(config: NavConfigSection[], t: (key: string) => string, countries?: readonly NavCountry[]): TranslatedNavSection[] {
  return config.map((section) => ({
    title: t(section.titleKey),
    key: section.key,
    url: section.url,
    icon: section.icon,
    items: section.items
      .filter((item) => hasRequiredCapability(item, countries))
      .map((item) => ({
        title: t(item.titleKey),
        url: item.url,
        href: item.href,
        icon: item.icon,
      })),
  }));
}

export function translateAdminNav(
  config: NavConfigSection[],
  t: (key: string) => string,
  userRole: string | undefined,
  settings: NavSettings | undefined,
  canOpenCountries: boolean,
) {
  if (userRole !== "admin" && userRole !== "editor") return [];

  return config
    .map((section) => ({
      title: t(section.titleKey),
      key: section.key,
      url: section.url,
      icon: section.icon,
      items: section.items
        .filter((item) => !item.allowedRoles || item.allowedRoles.includes(userRole))
        .filter((item) => !item.requiresSetting || !!settings?.features[item.requiresSetting])
        .filter((item) => item.requiresAccess !== "countries" || canOpenCountries)
        .map((item) => ({
          title: t(item.titleKey),
          url: item.url,
          href: item.href,
          icon: item.icon,
        })),
    }))
    .filter((section) => section.items.length > 0);
}

export function isNavUrlActive(url: string, pathname: string) {
  if (url === "/") return pathname === "/";
  return pathname === url || pathname.startsWith(`${url}/`);
}

export function getActiveNavSection(sections: TranslatedNavSection[], pathname: string) {
  const activeItemUrl = getActiveNavItemUrl(sections, pathname);
  if (activeItemUrl === null) return null;
  return sections.find((section) => section.items.some((item) => item.url === activeItemUrl)) ?? null;
}

export function getActiveNavItemUrl(sections: TranslatedNavSection[], pathname: string) {
  let activeUrl: string | null = null;

  for (const section of sections) {
    for (const item of section.items) {
      if (item.href || !isNavUrlActive(item.url, pathname)) continue;
      if (activeUrl === null || item.url.length > activeUrl.length) activeUrl = item.url;
    }
  }

  return activeUrl;
}
