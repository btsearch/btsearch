import type { Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";

export function hasFeatureUnder(map: MapLibreMap, event: MapMouseEvent, layerIds: readonly string[]): boolean {
  const layers = layerIds.filter((layerId) => map.getLayer(layerId) !== undefined);
  return layers.length > 0 && map.queryRenderedFeatures(event.point, { layers }).length > 0;
}
