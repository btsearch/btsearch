import { blockedUserParamsSchema, noContentSchema } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";
import type { z } from "zod/v4";

import { requireSignedInUserId } from "../../../../../features/access/access.js";
import { blockUser } from "../../../../../features/blocks/users.js";
import type { ReplyPayload } from "../../../../../interfaces/fastify.interface.js";
import type { EmptyResponse, Route } from "../../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "Block a user",
  description:
    "You stop seeing the user's comments, lists and profile, and their entry in the hunters directory. Photos on stations stay, because moderators approve them. " +
    "The user is not told. Blocking someone you already block changes nothing and returns 204 as well.",
  params: blockedUserParamsSchema,
  response: { 204: noContentSchema },
};
const errorReasons = {
  400: "You cannot block yourself.",
  404: "There is no such user.",
};
type ReqParams = { Params: z.infer<typeof blockedUserParamsSchema> };

async function handler(req: FastifyRequest<ReqParams>, res: ReplyPayload<EmptyResponse>) {
  await blockUser(requireSignedInUserId(req), req.params.userId);

  return res.status(204).send();
}

const putBlockedUser: Route<ReqParams, void> = {
  url: "/me/blocked-users/:userId",
  method: "PUT",
  config: { permissions: ["create:blocks"], errorReasons },
  schema: schemaRoute,
  handler,
};

export default putBlockedUser;
