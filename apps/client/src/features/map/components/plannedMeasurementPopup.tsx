import { type Map as MapLibreMap, Popup } from "maplibre-gl";
import { createRoot } from "react-dom/client";

import type { PlannedMeasurementFrame } from "../data/plannedMeasurements";
import { PemPopupContent } from "./pemPopupContent";

const POPUP_OFFSET = 16;

export function openPlannedMeasurementPopup(
  map: MapLibreMap,
  { entries, latitude, longitude }: PlannedMeasurementFrame,
  onOpenStation: (stationId: number) => boolean | void,
): Popup {
  const container = document.createElement("div");
  container.className = "station-popup-container outline-none";
  container.tabIndex = -1;
  const root = createRoot(container);
  const popup = new Popup({
    className: "station-map-popup",
    closeButton: false,
    closeOnClick: true,
    maxWidth: "none",
    offset: POPUP_OFFSET,
  })
    .setLngLat([longitude, latitude])
    .setDOMContent(container)
    .addTo(map);

  container.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    popup.remove();
  });
  popup.on("close", () => queueMicrotask(() => root.unmount()));

  root.render(
    <PemPopupContent
      entries={entries}
      latitude={latitude}
      longitude={longitude}
      onClose={() => popup.remove()}
      onOpenStation={(stationId) => {
        if (onOpenStation(stationId) !== false) popup.remove();
      }}
    />,
  );

  return popup;
}
