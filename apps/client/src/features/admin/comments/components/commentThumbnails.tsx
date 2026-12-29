import type { Comment } from "@openbts/shared/contract";
import { useTranslation } from "react-i18next";

import { ImageThumbnails, type ThumbnailSize } from "./imageThumbnails";
import { type LightboxPhoto, PhotoLightbox } from "@/components/photos/photoLightbox";
import { getStationNumber } from "@/features/station-details/station/utils/stations";

type CommentThumbnailsProps = {
  comment: Comment;
  size?: ThumbnailSize;
  limit?: number;
  className?: string;
};

function toLightboxPhotos(comment: Comment, stationLabel: string): LightboxPhoto[] {
  const extra = comment.station === undefined ? undefined : `${stationLabel}: ${getStationNumber(comment.station)}`;

  return comment.attachments.map((attachment) => ({
    id: attachment.id,
    urls: { thumb: attachment.url, display: attachment.url, full: attachment.url },
    width: null,
    height: null,
    note: null,
    takenAt: null,
    createdAt: comment.createdAt,
    author: comment.author,
    extra,
  }));
}

export function CommentThumbnails({ comment, ...props }: CommentThumbnailsProps) {
  const { t } = useTranslation("common");
  const photos = toLightboxPhotos(comment, t("labels.station"));
  return <ImageThumbnails images={comment.attachments} renderLightbox={(lightbox) => <PhotoLightbox photos={photos} {...lightbox} />} {...props} />;
}
