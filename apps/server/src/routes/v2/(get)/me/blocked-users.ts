import { blockedUserSchema } from "@openbts/shared/contract";
import type { BlockedUser } from "@openbts/shared/contract";
import type { RouteGenericInterface } from "fastify";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import { requireSignedInUserId } from "../../../../features/access/access.js";
import { loadBlockedUsers } from "../../../../features/blocks/users.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "List the users you blocked",
  description: "Returns all of them in one response, the latest first.",
  querystring: z.object({}).strict(),
  response: {
    200: z.object({
      data: z.array(blockedUserSchema),
    }),
  },
};

async function handler(req: FastifyRequest, res: ReplyPayload<JSONBody<BlockedUser[]>>) {
  res.header("Cache-Control", "private, no-store");
  return res.send({ data: await loadBlockedUsers(requireSignedInUserId(req)) });
}

const getBlockedUsers: Route<RouteGenericInterface, BlockedUser[]> = {
  url: "/me/blocked-users",
  method: "GET",
  config: { permissions: ["read:blocks"] },
  schema: schemaRoute,
  handler,
};

export default getBlockedUsers;
