import { hiddenContentSchema } from "@openbts/shared/contract";
import type { HiddenContent } from "@openbts/shared/contract";
import type { RouteGenericInterface } from "fastify";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import { requireSignedInUserId } from "../../../../features/access/access.js";
import { loadHiddenContent } from "../../../../features/blocks/hiddenContent.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "List the content you hid",
  description:
    "The comments and lists you hid or reported, all in one response, the latest first. " +
    "Something its author has since deleted or made private is left out.",
  querystring: z.object({}).strict(),
  response: {
    200: z.object({
      data: z.array(hiddenContentSchema),
    }),
  },
};

async function handler(req: FastifyRequest, res: ReplyPayload<JSONBody<HiddenContent[]>>) {
  res.header("Cache-Control", "private, no-store");
  return res.send({ data: await loadHiddenContent(req, requireSignedInUserId(req)) });
}

const getHiddenContent: Route<RouteGenericInterface, HiddenContent[]> = {
  url: "/me/hidden-content",
  method: "GET",
  config: { permissions: ["read:blocks"] },
  schema: schemaRoute,
  handler,
};

export default getHiddenContent;
