import { reportedContentListQuerySchema, reportedContentListSchema } from "@openbts/shared/contract";
import type { Paging, ReportedContentList, ReportedContentListQuery } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";

import { ErrorResponse } from "../../../../errors.js";
import { accessFromRequest } from "../../../../features/access/access.js";
import { listReportedContent, serializeReportedContent } from "../../../../features/reports/read.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";
import { encodeCursor, resolveOffset } from "../../../../lib/cursor.js";

const schemaRoute = {
  summary: "List reported content",
  description:
    "One item per reported comment, photo, list or user, however many people reported it. " +
    "The latest come first. With `statuses=open` the oldest come first, so the item that has waited longest is at the top. " +
    "Administrators get everything. Editors get comments and photos of stations in a country or region their grant covers, except their own. " +
    "An open item is left out once what was reported has been deleted.",
  querystring: reportedContentListQuerySchema,
  response: {
    200: reportedContentListSchema,
  },
};
type ReqQuery = { Querystring: ReportedContentListQuery };

async function handler(req: FastifyRequest<ReqQuery>, res: ReplyPayload<JSONBody<ReportedContentList>>) {
  const { include, limit } = req.query;
  const offset = resolveOffset(req.query);

  const access = await accessFromRequest(req);
  if (access === null) throw new ErrorResponse("UNAUTHORIZED");

  const { rows, total } = await listReportedContent(access, req.query, { limit: limit + 1, offset });
  const paging: Paging = { limit, nextCursor: rows.length > limit ? encodeCursor({ offset: offset + limit }) : null };
  if (total !== null) paging.total = total;

  res.header("Cache-Control", "private, no-store");
  return res.send({ data: await serializeReportedContent(rows.slice(0, limit), access.userId, include), paging });
}

const getReportedContentList: Route<ReqQuery, ReportedContentList> = {
  url: "/reported-content",
  method: "GET",
  config: { permissions: ["read_all:reports"] },
  schema: schemaRoute,
  handler,
};

export default getReportedContentList;
