import {
  attachments,
  locationPhotos,
  locations,
  regions,
  reportedContent,
  stationComments,
  stationPhotoSelections,
  stations,
  users,
} from "@openbts/drizzle";
import type { ContentStation, ReportTarget } from "@openbts/shared/contract";
import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { z } from "zod/v4";

import db from "../../database/psql.js";
import { ErrorResponse } from "../../errors.js";
import { unique } from "../../lib/collections.js";
import { loadHiddenCountryCodes } from "../countries/visibility.js";
import { findVisibleStation, serializeStations } from "../stations/read.js";

type TargetDetails = { authorId: string | null; stationId: number | null; excerpt: string | null };
export type FoundTarget = TargetDetails &
  (
    | { type: "comment"; commentId: string }
    | { type: "photo"; locationPhotoId: number }
    | { type: "list"; listId: number }
    | { type: "user"; reportedUserId: string }
  );

const uuidSchema = z.uuid();

async function findCommentTarget(req: FastifyRequest, commentId: string): Promise<FoundTarget> {
  const [comment] = await db
    .select({ authorId: stationComments.user_id, stationId: stationComments.station_id, content: stationComments.content })
    .from(stationComments)
    .where(and(eq(stationComments.id, commentId), eq(stationComments.status, "approved")))
    .limit(1);
  if (!comment) throw new ErrorResponse("NOT_FOUND");

  await findVisibleStation(req, comment.stationId);
  return { type: "comment", commentId, authorId: comment.authorId, stationId: comment.stationId, excerpt: comment.content };
}

async function findPhotoTarget(req: FastifyRequest, fileId: string): Promise<FoundTarget> {
  const hiddenCountryCodes = await loadHiddenCountryCodes(req);
  const placements = await db
    .select({
      id: locationPhotos.id,
      authorId: locationPhotos.uploaded_by,
      note: locationPhotos.note,
      stationId: sql<number | null>`(
        SELECT min(${stationPhotoSelections.station_id}) FROM ${stationPhotoSelections}
        WHERE ${stationPhotoSelections.location_photo_id} = ${locationPhotos.id}
      )`,
      openItemId: reportedContent.id,
    })
    .from(locationPhotos)
    .innerJoin(attachments, eq(attachments.id, locationPhotos.attachment_id))
    .innerJoin(locations, eq(locations.id, locationPhotos.location_id))
    .innerJoin(regions, eq(regions.id, locations.region_id))
    .leftJoin(reportedContent, and(eq(reportedContent.locationPhotoId, locationPhotos.id), eq(reportedContent.status, "open")))
    .where(and(eq(attachments.uuid, fileId), notInArray(regions.countryCode, hiddenCountryCodes)))
    .orderBy(desc(locationPhotos.id));
  const photo =
    placements.find((placement) => placement.openItemId !== null) ?? placements.find((placement) => placement.stationId !== null) ?? placements[0];
  if (!photo) throw new ErrorResponse("NOT_FOUND");

  return { type: "photo", locationPhotoId: photo.id, authorId: photo.authorId, stationId: photo.stationId, excerpt: photo.note };
}

async function findListTarget(publicId: string): Promise<FoundTarget> {
  const list = await db.query.userLists.findFirst({
    where: { uuid: publicId, is_public: true },
    columns: { id: true, name: true, description: true, created_by: true },
  });
  if (!list) throw new ErrorResponse("NOT_FOUND");

  const excerpt = list.description ? `${list.name}\n\n${list.description}` : list.name;
  return { type: "list", listId: list.id, authorId: list.created_by, stationId: null, excerpt };
}

async function findUserTarget(userId: string): Promise<FoundTarget> {
  const [user] = await db.select({ bio: users.bio }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new ErrorResponse("NOT_FOUND");

  return { type: "user", reportedUserId: userId, authorId: userId, stationId: null, excerpt: user.bio };
}

export async function findReportTarget(req: FastifyRequest, type: ReportTarget, targetId: string): Promise<FoundTarget> {
  if (type === "list") return findListTarget(targetId);

  const id = uuidSchema.safeParse(targetId);
  if (!id.success) throw new ErrorResponse("NOT_FOUND");
  if (type === "comment") return findCommentTarget(req, id.data);
  if (type === "photo") return findPhotoTarget(req, id.data);
  return findUserTarget(id.data);
}

export async function loadTargetStations(targets: readonly { stationId: number | null }[]): Promise<Map<number, ContentStation>> {
  const stationIds = unique(targets.map((target) => target.stationId));
  if (stationIds.length === 0) return new Map();

  const rows = await db.select().from(stations).where(inArray(stations.id, stationIds));
  const listedStations = await serializeStations(rows, ["location"]);
  return new Map(listedStations.map((station) => [station.id, station]));
}
