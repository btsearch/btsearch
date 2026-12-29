import { hiddenContentParamsSchema, noContentSchema } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";
import type { z } from "zod/v4";

import { requireSignedInUserId } from "../../../../../../features/access/access.js";
import { showContent } from "../../../../../../features/blocks/hiddenContent.js";
import type { ReplyPayload } from "../../../../../../interfaces/fastify.interface.js";
import type { EmptyResponse, Route } from "../../../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "Show hidden content again",
  description: "Also returns 204 if it was not hidden.",
  params: hiddenContentParamsSchema,
  response: { 204: noContentSchema },
};
type ReqParams = { Params: z.infer<typeof hiddenContentParamsSchema> };

async function handler(req: FastifyRequest<ReqParams>, res: ReplyPayload<EmptyResponse>) {
  await showContent(requireSignedInUserId(req), req.params.targetType, req.params.targetId);

  return res.status(204).send();
}

const deleteHiddenContent: Route<ReqParams, void> = {
  url: "/me/hidden-content/:targetType/:targetId",
  method: "DELETE",
  config: { permissions: ["delete:blocks"] },
  schema: schemaRoute,
  handler,
};

export default deleteHiddenContent;
