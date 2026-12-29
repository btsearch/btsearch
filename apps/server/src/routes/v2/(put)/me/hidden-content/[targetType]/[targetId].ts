import { hiddenContentParamsSchema, noContentSchema } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";
import type { z } from "zod/v4";

import { requireSignedInUserId } from "../../../../../../features/access/access.js";
import { hideContent } from "../../../../../../features/blocks/hiddenContent.js";
import type { ReplyPayload } from "../../../../../../interfaces/fastify.interface.js";
import type { EmptyResponse, Route } from "../../../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "Hide a comment or a list",
  description: "Hides it from you only. Nobody else is affected and its author is not told. Hiding it again changes nothing and returns 204 as well.",
  params: hiddenContentParamsSchema,
  response: { 204: noContentSchema },
};
const errorReasons = {
  400: "You cannot hide something you added.",
  404: "There is no such comment or public list, or you cannot see it.",
};
type ReqParams = { Params: z.infer<typeof hiddenContentParamsSchema> };

async function handler(req: FastifyRequest<ReqParams>, res: ReplyPayload<EmptyResponse>) {
  await hideContent(req, requireSignedInUserId(req), req.params.targetType, req.params.targetId);

  return res.status(204).send();
}

const putHiddenContent: Route<ReqParams, void> = {
  url: "/me/hidden-content/:targetType/:targetId",
  method: "PUT",
  config: { permissions: ["create:blocks"], errorReasons },
  schema: schemaRoute,
  handler,
};

export default putHiddenContent;
