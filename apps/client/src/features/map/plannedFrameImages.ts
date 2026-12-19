import type { Map as MapLibreMap } from "maplibre-gl";

import type { PlannedMeasurementFrame } from "./data/plannedMeasurements";

const FRAME_PIXEL_RATIO = 2;
const FRAME_IMAGE_SIZE = 32 * FRAME_PIXEL_RATIO;
const FRAME_SIZE = 26 * FRAME_PIXEL_RATIO;
const FRAME_CORNER_RADIUS = 2 * FRAME_PIXEL_RATIO;
const FRAME_LINE_WIDTH = 2.5 * FRAME_PIXEL_RATIO;
const FRAME_HALO_WIDTH = 4.7 * FRAME_PIXEL_RATIO;
const FRAME_HALO_COLOR = "rgba(255, 255, 255, 0.9)";
const FRAME_LENGTH = 4 * (FRAME_SIZE - 2 * FRAME_CORNER_RADIUS) + 2 * Math.PI * FRAME_CORNER_RADIUS;

function traceFrameFromTopCenter(ctx: CanvasRenderingContext2D): void {
  const center = FRAME_IMAGE_SIZE / 2;
  const near = center - FRAME_SIZE / 2;
  const far = center + FRAME_SIZE / 2;

  ctx.beginPath();
  ctx.moveTo(center, near);
  ctx.arcTo(far, near, far, far, FRAME_CORNER_RADIUS);
  ctx.arcTo(far, far, near, far, FRAME_CORNER_RADIUS);
  ctx.arcTo(near, far, near, near, FRAME_CORNER_RADIUS);
  ctx.arcTo(near, near, far, near, FRAME_CORNER_RADIUS);
  ctx.closePath();
}

function createFrameImage(colors: readonly string[]): ImageData | null {
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_IMAGE_SIZE;
  canvas.height = FRAME_IMAGE_SIZE;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  traceFrameFromTopCenter(ctx);
  ctx.strokeStyle = FRAME_HALO_COLOR;
  ctx.lineWidth = FRAME_HALO_WIDTH;
  ctx.stroke();

  const segment = FRAME_LENGTH / colors.length;
  ctx.lineWidth = FRAME_LINE_WIDTH;
  ctx.setLineDash(colors.length > 1 ? [segment, FRAME_LENGTH - segment] : []);
  colors.forEach((color, index) => {
    ctx.strokeStyle = color;
    ctx.lineDashOffset = -segment * index;
    ctx.stroke();
  });

  return ctx.getImageData(0, 0, FRAME_IMAGE_SIZE, FRAME_IMAGE_SIZE);
}

export function getFrameImageId(colors: readonly string[]): string {
  return `planned-frame:${colors.join(",")}`;
}

export function addFrameImages(map: MapLibreMap, frames: readonly Pick<PlannedMeasurementFrame, "colors">[]): void {
  for (const { colors } of frames) {
    const imageId = getFrameImageId(colors);
    if (map.hasImage(imageId)) continue;
    const imageData = createFrameImage(colors);
    if (imageData) map.addImage(imageId, imageData, { pixelRatio: FRAME_PIXEL_RATIO });
  }
}
