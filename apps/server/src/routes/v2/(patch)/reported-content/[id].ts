import { reportedContentParamsSchema, reportedContentSchema, reportedContentUpdateSchema } from "@openbts/shared/contract";
import type { ReportedContent, ReportedContentUpdate } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import { ErrorResponse } from "../../../../errors.js";
import { accessFromRequest } from "../../../../features/access/access.js";
import { findReportedContent, serializeReportedContent } from "../../../../features/reports/read.js";
import { resolveReportedContent } from "../../../../features/reports/resolve.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "Resolve a reported item",
  description:
    "Closes every report on the item with one decision, which cannot be changed afterwards. " +
    "Editors can resolve comments and photos of stations their grant covers, except their own. Lists and users need an administrator.",
  params: reportedContentParamsSchema,
  body: reportedContentUpdateSchema,
  response: {
    200: z.object({
      data: reportedContentSchema,
    }),
  },
};
const errorReasons = {
  403: "Removing a photo needs editor access to every location that uses it.",
  404: "There is no such item, what was reported has been deleted, or it is outside your editor access.",
  409: "The item has already been resolved.",
};
type RequestData = { Params: z.infer<typeof reportedContentParamsSchema>; Body: ReportedContentUpdate };

async function handler(req: FastifyRequest<RequestData>, res: ReplyPayload<JSONBody<ReportedContent>>) {
  const { id } = req.params;
  const access = await accessFromRequest(req);
  if (access === null) throw new ErrorResponse("UNAUTHORIZED");

  const row = await findReportedContent(access, id);
  if (!row) throw new ErrorResponse("NOT_FOUND");

  await resolveReportedContent(req, row, req.body.status, access.userId);

  const resolved = await findReportedContent(access, id);
  const [item] = resolved ? await serializeReportedContent([resolved], access.userId) : [];
  if (!item) throw new ErrorResponse("NOT_FOUND");

  return res.send({ data: item });
}

const updateReportedContent: Route<RequestData, ReportedContent> = {
  url: "/reported-content/:id",
  method: "PATCH",
  config: { permissions: ["moderate:reports"], errorReasons },
  schema: schemaRoute,
  handler,
};

export default updateReportedContent;
