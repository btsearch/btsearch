import { type Map as MapLibreMap, Popup } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";

import type { EstimatedSiteMarker } from "./estimatedSites";

export type OpenSitePopup = { popup: Popup; container: HTMLElement; marker: EstimatedSiteMarker };

const POPUP_OFFSET = 18;

export function useEstimatedSitePopup(map: MapLibreMap | null) {
  const [openPopup, setOpenPopup] = useState<OpenSitePopup | null>(null);
  const openPopupRef = useRef<OpenSitePopup | null>(null);

  const showPopup = useCallback(
    (marker: EstimatedSiteMarker) => {
      if (!map) return;
      openPopupRef.current?.popup.remove();

      const container = document.createElement("div");
      container.className = "station-popup-container outline-none";
      container.tabIndex = -1;
      const popup = new Popup({ className: "station-map-popup", closeButton: false, closeOnClick: true, maxWidth: "none", offset: POPUP_OFFSET })
        .setLngLat([marker.longitude, marker.latitude])
        .setDOMContent(container);
      const entry: OpenSitePopup = { popup, container, marker };
      container.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        popup.remove();
      });
      void popup.once("close", () => {
        if (openPopupRef.current !== entry) return;
        openPopupRef.current = null;
        setOpenPopup(null);
      });

      openPopupRef.current = entry;
      setOpenPopup(entry);
      popup.addTo(map);
    },
    [map],
  );

  useEffect(() => {
    return () => {
      const entry = openPopupRef.current;
      openPopupRef.current = null;
      entry?.popup.remove();
    };
  }, []);

  return { openPopup, showPopup };
}
