import type { FeatureCollection } from "geojson";
import type { LayerSpecification, Map as MapLibreMap } from "maplibre-gl";

import { PLANNED_PEM_LAYER_ID, PLANNED_PEM_SOURCE_ID, STATION_LAYER_IDS } from "./constants";
import type { PlannedMeasurementFrame } from "./data/plannedMeasurements";
import { PIN_HEAD_OFFSET } from "./pieChart";
import { getFrameImageId } from "./plannedFrameImages";

const ZOOMED_OUT_FRAME_SCALE = 24 / 26;

export const FRAME_LAYER_CONFIG: LayerSpecification = {
  id: PLANNED_PEM_LAYER_ID,
  type: "symbol",
  source: PLANNED_PEM_SOURCE_ID,
  layout: {
    "icon-image": ["get", "imageId"],
    "icon-size": ["interpolate", ["linear"], ["zoom"], 9, ZOOMED_OUT_FRAME_SCALE, 10.5, 1],
    "icon-offset": ["case", ["get", "isOnPin"], ["literal", [0, -PIN_HEAD_OFFSET]], ["literal", [0, 0]]],
    "icon-allow-overlap": true,
    "icon-ignore-placement": true,
  },
};

export function toFrameFeatures(frames: readonly PlannedMeasurementFrame[], areStationsPins: boolean): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: frames.map(({ key, latitude, longitude, point, colors }) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [longitude, latitude] },
      properties: { key, locationId: point?.id ?? null, imageId: getFrameImageId(colors), isOnPin: areStationsPins && point !== null },
    })),
  };
}

export function keepFramesAboveStations(map: MapLibreMap): void {
  const order = map.getLayersOrder();
  const topStationIndex = Math.max(...STATION_LAYER_IDS.map((layerId) => order.indexOf(layerId)));
  if (order.indexOf(PLANNED_PEM_LAYER_ID) < topStationIndex) map.moveLayer(PLANNED_PEM_LAYER_ID, order[topStationIndex + 1]);
}
