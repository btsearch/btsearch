import { reportedContentParamsSchema, reportedContentQuerySchema, reportedContentSchema } from "@openbts/shared/contract";
import type { ReportedContent, ReportedContentQuery } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import { ErrorResponse } from "../../../../errors.js";
import { accessFromRequest } from "../../../../features/access/access.js";
import { findReportedContent, serializeReportedContent } from "../../../../features/reports/read.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "Get a reported item",
  params: reportedContentParamsSchema,
  querystring: reportedContentQuerySchema,
  response: {
    200: z.object({
      data: reportedContentSchema,
    }),
  },
};
const errorReasons = {
  404: "There is no such item, what was reported has been deleted, or it is outside your editor access.",
};
type RequestData = { Params: z.infer<typeof reportedContentParamsSchema>; Querystring: ReportedContentQuery };

async function handler(req: FastifyRequest<RequestData>, res: ReplyPayload<JSONBody<ReportedContent>>) {
  const access = await accessFromRequest(req);
  if (access === null) throw new ErrorResponse("UNAUTHORIZED");

  const row = await findReportedContent(access, req.params.id);
  if (!row) throw new ErrorResponse("NOT_FOUND");
  const [item] = await serializeReportedContent([row], access.userId, req.query.include);
  if (!item) throw new ErrorResponse("NOT_FOUND");

  res.header("Cache-Control", "private, no-store");
  return res.send({ data: item });
}

const getReportedContent: Route<RequestData, ReportedContent> = {
  url: "/reported-content/:id",
  method: "GET",
  config: { permissions: ["read_all:reports"], errorReasons },
  schema: schemaRoute,
  handler,
};

export default getReportedContent;
