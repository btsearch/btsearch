import type { MenuRootChangeEventDetails } from "@base-ui/react/menu";
import { Copy01Icon, MapsLocation01Icon, MountainIcon, RulerIcon, Share08Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import type { MapPoint, MapPointStation } from "../data/mapPoints";
import { getLocationMapHash, getPlaceMapHash } from "../mapLinks";
import { PopupBrandMark, PopupLocationHeader } from "./popupParts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { useMap } from "@/components/ui/map";
import { Skeleton } from "@/components/ui/skeleton";
import { countriesQueryOptions } from "@/features/shared/lookups";
import { elevationQueryOptions } from "@/features/station-details/api";
import { NAV_APP_CONFIG } from "@/features/station-details/components/navLinks";
import { getStationNumber } from "@/features/station-details/station/utils/stations";
import { findTerrainReceiverBounds } from "@/features/terrain-profile/availability";
import type { TerrainProfileStationTarget } from "@/features/terrain-profile/types";
import { usePreferences } from "@/hooks/usePreferences";
import { formatCoordinates } from "@/lib/geo/coordinates";

const OUTSIDE_PRESS_GRACE_MS = 500;
const SHARED_COORDINATE_DECIMALS = 6;

type MapContextMenuPoint = { latitude: number; longitude: number };

export type MapContextMenuTarget = MapContextMenuPoint & { location?: MapPoint };

type StartTerrainProfile = (station: TerrainProfileStationTarget) => void;

type MapContextMenuProps = {
  target: MapContextMenuTarget | null;
  onClose: () => void;
  onMeasure: (point: MapContextMenuPoint) => void;
  onStartTerrainProfile?: StartTerrainProfile;
};

function MapContextMenuElevation({ latitude, longitude }: MapContextMenuPoint) {
  const { t } = useTranslation("common");
  const { data: elevation, isPending } = useQuery(elevationQueryOptions(latitude, longitude));

  return (
    <div className="flex items-center gap-1.5 px-1.5 py-1 text-xs text-muted-foreground">
      <HugeiconsIcon icon={MountainIcon} className="size-4" aria-hidden="true" />
      {t("labels.elevation")}
      {isPending ? (
        <Skeleton className="ml-auto h-3 w-10 rounded" />
      ) : (
        <span className="ml-auto text-foreground tabular-nums">{elevation === undefined ? "-" : `${elevation} m`}</span>
      )}
    </div>
  );
}

type MapContextMenuTerrainItemsProps = {
  location: MapPoint;
  onStart: StartTerrainProfile;
};

function MapContextMenuTerrainItems({ location, onStart }: MapContextMenuTerrainItemsProps) {
  const { t } = useTranslation(["terrainProfile", "main"]);
  const { data: countries } = useQuery(countriesQueryOptions());
  const receiverBounds = findTerrainReceiverBounds(location.countryCode, countries);
  const [firstStation, ...otherStations] = location.stations;
  if (receiverBounds === null || firstStation === undefined) return null;

  const getOperatorName = (station: MapPointStation) => station.operatorName || t("main:unknownOperator");
  const start = (station: MapPointStation) =>
    onStart({
      source: location.source,
      id: station.id,
      operatorId: station.operatorId,
      siteId: getStationNumber(station),
      operatorName: getOperatorName(station),
      latitude: location.latitude,
      longitude: location.longitude,
      city: location.city,
      address: location.address,
      receiverBounds,
    });

  if (otherStations.length === 0) {
    return (
      <DropdownMenuItem onClick={() => start(firstStation)} className="cursor-pointer">
        <HugeiconsIcon icon={MountainIcon} />
        {t("actions.analyze")}
      </DropdownMenuItem>
    );
  }

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="cursor-pointer">
        <HugeiconsIcon icon={MountainIcon} />
        {t("actions.analyze")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent collisionPadding={8}>
        {location.stations.map((station) => (
          <DropdownMenuItem key={station.id} onClick={() => start(station)} className="cursor-pointer">
            <PopupBrandMark brand={station.brand} color={station.color} />
            <span className="min-w-0 truncate">{getOperatorName(station)}</span>
            <span className="ml-auto pl-3 font-mono text-xs text-muted-foreground tabular-nums">{getStationNumber(station)}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function MapContextMenu({ target, onClose, onMeasure, onStartTerrainProfile }: MapContextMenuProps) {
  const { t } = useTranslation(["main", "common", "settings", "stationDetails"]);
  const { map } = useMap();
  const { preferences } = usePreferences();
  const [shownTarget, setShownTarget] = useState(target);
  const openedAtRef = useRef(0);

  if (target !== null && target !== shownTarget) setShownTarget(target);

  useEffect(() => {
    if (target !== null) openedAtRef.current = performance.now();
  }, [target]);

  useEffect(() => {
    if (!map || target === null) return;
    map.on("movestart", onClose);
    return () => {
      map.off("movestart", onClose);
    };
  }, [map, target, onClose]);

  const anchor = useMemo(() => {
    if (!map || shownTarget === null) return null;
    const container = map.getContainer();
    return {
      contextElement: container,
      getBoundingClientRect: () => {
        const { x, y } = map.project([shownTarget.longitude, shownTarget.latitude]);
        const rect = container.getBoundingClientRect();
        return DOMRect.fromRect({ x: rect.left + x, y: rect.top + y, width: 0, height: 0 });
      },
    };
  }, [map, shownTarget]);

  if (shownTarget === null) return null;

  const { latitude, longitude, location } = shownTarget;
  const coordinates = formatCoordinates(latitude, longitude, preferences.gpsFormat);
  const decimalCoordinates = formatCoordinates(latitude, longitude, "decimal");
  const navigationApps = preferences.navigationApps;
  const navigationItems = navigationApps.map((app) => {
    const config = NAV_APP_CONFIG[app];
    return (
      <DropdownMenuItem key={app} onClick={() => window.open(config.url(latitude, longitude), "_blank", "noreferrer")} className="cursor-pointer">
        <config.Icon className="size-4" />
        {navigationApps.length === 1 ? t("settings:preferences.openWith", { app: config.label }) : config.label}
      </DropdownMenuItem>
    );
  });

  const handleOpenChange = (open: boolean, eventDetails: MenuRootChangeEventDetails) => {
    if (open) return;
    if (eventDetails.reason === "outside-press" && performance.now() - openedAtRef.current < OUTSIDE_PRESS_GRACE_MS) {
      eventDetails.cancel();
      return;
    }
    onClose();
  };

  const copy = (text: string, successMessage: string) => {
    void navigator.clipboard.writeText(text).then(
      () => toast.success(successMessage),
      () => toast.error(t("stationDetails:copyFailed")),
    );
  };

  const handleShare = () => {
    const hash =
      location === undefined
        ? getPlaceMapHash({
            latitude: Number(latitude.toFixed(SHARED_COORDINATE_DECIMALS)),
            longitude: Number(longitude.toFixed(SHARED_COORDINATE_DECIMALS)),
          })
        : getLocationMapHash(location, location.source);
    const title = [location?.city, location?.address].filter(Boolean).join(" - ") || coordinates;
    const url = `${window.location.origin}/#${hash}`;
    if (navigator.share) {
      void navigator.share({ title, url }).catch(() => {});
      return;
    }
    copy(url, t("common:actions.linkCopied"));
  };

  return (
    <DropdownMenu open={target !== null} onOpenChange={handleOpenChange} modal={false}>
      <DropdownMenuContent anchor={anchor} collisionPadding={8} className="w-auto min-w-56">
        {location !== undefined && (location.city || location.address || location.regionName) ? (
          <div className="-mx-1 -mt-1 mb-1">
            <PopupLocationHeader city={location.city} region={location.regionName} address={location.address} />
          </div>
        ) : null}
        <DropdownMenuItem onClick={() => copy(coordinates, t("common:actions.copied"))} className="cursor-pointer">
          <HugeiconsIcon icon={Copy01Icon} />
          <span className="flex min-w-0 flex-col">
            {t("popup.copyCoordinates")}
            <span className="font-mono text-xs text-muted-foreground tabular-nums">{coordinates}</span>
          </span>
        </DropdownMenuItem>
        {preferences.gpsFormat === "decimal" ? null : (
          <DropdownMenuItem onClick={() => copy(decimalCoordinates, t("common:actions.copied"))} className="cursor-pointer">
            <HugeiconsIcon icon={Copy01Icon} />
            <span className="flex min-w-0 flex-col">
              {t("mapMenu.copyDecimal")}
              <span className="font-mono text-xs text-muted-foreground tabular-nums">{decimalCoordinates}</span>
            </span>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onMeasure({ latitude, longitude })} className="cursor-pointer">
          <HugeiconsIcon icon={RulerIcon} />
          {t("mapMenu.measure")}
        </DropdownMenuItem>
        {location === undefined || onStartTerrainProfile === undefined ? null : (
          <MapContextMenuTerrainItems location={location} onStart={onStartTerrainProfile} />
        )}
        {navigationApps.length > 1 ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="cursor-pointer">
              <HugeiconsIcon icon={MapsLocation01Icon} />
              {t("settings:preferences.navigationApps")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent collisionPadding={8}>{navigationItems}</DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : (
          navigationItems
        )}
        <DropdownMenuItem onClick={handleShare} className="cursor-pointer">
          <HugeiconsIcon icon={Share08Icon} />
          {t("popup.shareLocation")}
        </DropdownMenuItem>
        {preferences.showElevation ? (
          <>
            <DropdownMenuSeparator />
            <MapContextMenuElevation latitude={latitude} longitude={longitude} />
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
