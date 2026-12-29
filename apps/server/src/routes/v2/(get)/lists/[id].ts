import { listParamsSchema, listQuerySchema, listSchema } from "@openbts/shared/contract";
import type { List, ListQuery } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import { ErrorResponse } from "../../../../errors.js";
import { actorIdFromRequest } from "../../../../features/access/access.js";
import { hasStaffPermission } from "../../../../features/access/staff.js";
import { isListHiddenFrom } from "../../../../features/blocks/conditions.js";
import { toLists } from "../../../../features/lists/serialize.js";
import { assertListsEnabled, findListForViewer } from "../../../../features/lists/visibility.js";
import { loadOfficialVisibility } from "../../../../features/official/visibility.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "Get a list",
  description: "Asking for `include=owner` on someone else's list needs an administrator.",
  params: listParamsSchema,
  querystring: listQuerySchema,
  response: {
    200: z.object({
      data: listSchema,
    }),
  },
};
const errorReasons = {
  403: "Lists are disabled, or you asked for `include=owner` on someone else's list without being an administrator.",
  404: "The list is private and not yours, you hid it, or you blocked its owner.",
};
type RequestData = { Params: z.infer<typeof listParamsSchema>; Querystring: ListQuery };

async function handler(req: FastifyRequest<RequestData>, res: ReplyPayload<JSONBody<List>>) {
  assertListsEnabled();
  const viewerId = actorIdFromRequest(req);
  const { include } = req.query;

  const [row, visibility, isHidden] = await Promise.all([
    findListForViewer(req, req.params.id, viewerId),
    loadOfficialVisibility(req),
    isListHiddenFrom(req, req.params.id),
  ]);
  if (isHidden && !(await hasStaffPermission(req, { user_lists: ["read_all"] }))) throw new ErrorResponse("NOT_FOUND");

  const namesOwner = include?.includes("owner") && row.created_by !== viewerId;
  if (namesOwner && !(await hasStaffPermission(req, { user_lists: ["read_all"] }))) throw new ErrorResponse("INSUFFICIENT_PERMISSIONS");

  const [list] = await toLists([row], viewerId, visibility, include);
  if (!list) throw new ErrorResponse("NOT_FOUND");

  return res.send({ data: list });
}

const getList: Route<RequestData, List> = {
  url: "/lists/:id",
  method: "GET",
  config: { allowGuestAccess: true, errorReasons },
  schema: schemaRoute,
  handler,
};

export default getList;
