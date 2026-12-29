import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { type LightboxProps, useLightbox } from "@/components/lightbox";
import { PhotoWithFallback } from "@/components/photos/photoGridPrimitives";
import { cn } from "@/lib/utils";

export type ThumbnailSize = "sm" | "md";

type ImageThumbnailsProps = {
  images: readonly { id: string; url: string }[];
  renderLightbox: (props: Omit<LightboxProps, "slides">) => ReactNode;
  size?: ThumbnailSize;
  limit?: number;
  className?: string;
};

const LIST_CLASSES: Record<ThumbnailSize, string> = { sm: "gap-1", md: "gap-2" };
const TILE_CLASSES: Record<ThumbnailSize, string> = { sm: "size-10 rounded", md: "size-16 rounded-md" };

export function ImageThumbnails({ images, renderLightbox, size = "md", limit, className }: ImageThumbnailsProps) {
  const { t } = useTranslation(["admin", "stationDetails"]);
  const lightbox = useLightbox();

  if (images.length === 0) return null;

  const shownImages = limit === undefined ? images : images.slice(0, limit);
  const hiddenCount = images.length - shownImages.length;

  return (
    <div className={cn("flex flex-wrap items-center", LIST_CLASSES[size], className)}>
      {shownImages.map((image, index) => (
        <button
          key={image.id}
          type="button"
          {...lightbox.getTriggerProps(index)}
          className={cn(
            "relative shrink-0 cursor-pointer overflow-hidden border bg-muted transition-opacity hover:opacity-80",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            TILE_CLASSES[size],
          )}
          aria-label={t("stationDetails:photos.openPhoto", { number: index + 1 })}
        >
          <PhotoWithFallback
            src={image.url}
            alt=""
            className="size-full object-cover"
            fallbackClassName="[&_svg]:size-4"
            fallbackLabelClassName="sr-only"
            loading="lazy"
          />
        </button>
      ))}
      {hiddenCount > 0 ? (
        <span className="ml-0.5 text-xs font-medium tabular-nums text-muted-foreground" title={t("comments.morePhotos", { number: hiddenCount })}>
          +{hiddenCount}
        </span>
      ) : null}
      {renderLightbox({ ...lightbox.lightboxProps, loop: false })}
    </div>
  );
}
