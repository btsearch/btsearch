import { blockedUserParamsSchema, noContentSchema } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";
import type { z } from "zod/v4";

import { requireSignedInUserId } from "../../../../../features/access/access.js";
import { unblockUser } from "../../../../../features/blocks/users.js";
import type { ReplyPayload } from "../../../../../interfaces/fastify.interface.js";
import type { EmptyResponse, Route } from "../../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "Unblock a user",
  description: "Also returns 204 if you do not block the user.",
  params: blockedUserParamsSchema,
  response: { 204: noContentSchema },
};
type ReqParams = { Params: z.infer<typeof blockedUserParamsSchema> };

async function handler(req: FastifyRequest<ReqParams>, res: ReplyPayload<EmptyResponse>) {
  await unblockUser(requireSignedInUserId(req), req.params.userId);

  return res.status(204).send();
}

const deleteBlockedUser: Route<ReqParams, void> = {
  url: "/me/blocked-users/:userId",
  method: "DELETE",
  config: { permissions: ["delete:blocks"] },
  schema: schemaRoute,
  handler,
};

export default deleteBlockedUser;
