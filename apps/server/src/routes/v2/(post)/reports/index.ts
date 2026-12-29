import { noContentSchema, reportCreateSchema } from "@openbts/shared/contract";
import type { ReportCreate } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";

import { requireSignedInUserId } from "../../../../features/access/access.js";
import { reportContent } from "../../../../features/reports/create.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { EmptyResponse, Route } from "../../../../interfaces/routes.interface.js";
import { UNLIMITED, countAgainstLimit } from "../../../../lib/requestLimit.js";
import type { RouteRateLimit } from "../../../../plugins/ratelimit/rateLimiter.js";

const REPORT_LIMIT: RouteRateLimit = { url: "content-report", max: 30, window: 3600, roles: { admin: UNLIMITED, editor: UNLIMITED } };

const schemaRoute = {
  summary: "Report content or a user",
  description:
    "Sends a comment, photo, list or user to the moderators. The author is not told who reported them. " +
    "A comment or list you report is also hidden from you, and you can bring it back with `DELETE /me/hidden-content/:targetType/:targetId`. " +
    "Reporting something again while it waits for a moderator changes nothing and returns 204 as well.",
  body: reportCreateSchema,
  response: { 204: noContentSchema },
};
const errorReasons = {
  400: "You reported yourself or something you added, or `reason` is `other` and `note` is missing.",
  404: "There is no such comment, photo, list or user, or you cannot see it.",
  429: "You sent 30 reports within an hour.",
};
type ReqBody = { Body: ReportCreate };

async function handler(req: FastifyRequest<ReqBody>, res: ReplyPayload<EmptyResponse>) {
  const reporterId = requireSignedInUserId(req);
  await countAgainstLimit(req, res, REPORT_LIMIT);
  await reportContent(req, reporterId, req.body);

  return res.status(204).send();
}

const createReport: Route<ReqBody, void> = {
  url: "/reports",
  method: "POST",
  config: { permissions: ["create:reports"], errorReasons },
  schema: schemaRoute,
  handler,
};

export default createReport;
