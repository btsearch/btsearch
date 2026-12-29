import { stationComments, stations } from "@openbts/drizzle";
import { commentListSchema, userCommentListQuerySchema, userParamsSchema } from "@openbts/shared/contract";
import type { CommentList, Paging, UserCommentListQuery } from "@openbts/shared/contract";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import type { FastifyRequest } from "fastify/types/request.js";
import type { z } from "zod/v4";

import db from "../../../../../database/psql.js";
import { ErrorResponse } from "../../../../../errors.js";
import { actorIdFromRequest } from "../../../../../features/access/access.js";
import { commentShownTo } from "../../../../../features/blocks/conditions.js";
import { selectComments, serializeComments } from "../../../../../features/comments/read.js";
import { loadHiddenCountryCodes } from "../../../../../features/countries/visibility.js";
import { findShownProfileUser, profileCommentConditions } from "../../../../../features/users/profile.js";
import { loadUserRefViewer } from "../../../../../features/users/userRef.js";
import type { ReplyPayload } from "../../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../../interfaces/routes.interface.js";
import { encodeCursor, resolveOffset } from "../../../../../lib/cursor.js";
import { getRuntimeSettings } from "../../../../../lib/runtimeSettings.js";

const schemaRoute = {
  summary: "List a user's comments",
  description: "Only approved comments are listed. Comments you hid are left out.",
  params: userParamsSchema,
  querystring: userCommentListQuerySchema,
  response: {
    200: commentListSchema,
  },
};
const errorReasons = {
  403: "Comments are disabled.",
  404: "No user has this username, you blocked them, or the profile is private and you are not its owner.",
};
type ReqParams = { Params: z.infer<typeof userParamsSchema> };
type ReqQuery = { Querystring: UserCommentListQuery };
type RequestData = ReqParams & ReqQuery;

async function handler(req: FastifyRequest<RequestData>, res: ReplyPayload<JSONBody<CommentList>>) {
  const { operatorIds, sort, include, limit, includeTotal } = req.query;
  if (!getRuntimeSettings().enableStationComments) throw new ErrorResponse("FEATURE_DISABLED");
  const offset = resolveOffset(req.query);

  const [user, viewer, hidden] = await Promise.all([
    findShownProfileUser(req, req.params.username),
    loadUserRefViewer(req),
    loadHiddenCountryCodes(req),
  ]);

  const filters = and(
    ...profileCommentConditions(user.id, hidden),
    commentShownTo(actorIdFromRequest(req)),
    operatorIds ? inArray(stations.operator_id, operatorIds) : undefined,
  );
  const direction = sort === "createdAt" ? asc : desc;

  const [rows, totals] = await Promise.all([
    selectComments()
      .innerJoin(stations, eq(stations.id, stationComments.station_id))
      .where(filters)
      .orderBy(direction(stationComments.createdAt), direction(stationComments.id))
      .limit(limit + 1)
      .offset(offset),
    includeTotal
      ? db.select({ total: count() }).from(stationComments).innerJoin(stations, eq(stations.id, stationComments.station_id)).where(filters)
      : null,
  ]);
  const page = rows.slice(0, limit);
  const paging: Paging = { limit, nextCursor: rows.length > limit ? encodeCursor({ offset: offset + limit }) : null };
  if (totals) paging.total = totals[0]?.total ?? 0;

  res.header("Cache-Control", "private, no-store");
  return res.send({ data: await serializeComments(page, viewer, include), paging });
}

const getUserComments: Route<RequestData, CommentList> = {
  url: "/users/:username/comments",
  method: "GET",
  config: { allowGuestAccess: true, errorReasons },
  schema: schemaRoute,
  handler,
};

export default getUserComments;
