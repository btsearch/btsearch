import { bands } from "@openbts/drizzle";
import { isEGsmBand } from "@openbts/shared/contract/constants";
import { createSelectSchema } from "drizzle-orm/zod";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import db from "../../../../database/psql.js";
import { ErrorResponse } from "../../../../errors.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { IdParams, JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const bandSelectSchema = createSelectSchema(bands);
type Band = z.infer<typeof bandSelectSchema>;

const schemaRoute = {
  params: z.object({
    id: z.coerce.number<number>(),
  }),
  response: {
    200: z.object({
      data: bandSelectSchema,
    }),
  },
};

async function handler(req: FastifyRequest<IdParams>, res: ReplyPayload<JSONBody<Band>>) {
  const { id } = req.params;

  const band = await db.query.bands.findFirst({
    where: {
      id: id,
    },
  });
  if (!band || isEGsmBand(band)) throw new ErrorResponse("NOT_FOUND");

  return res.send({ data: band });
}

const getBand: Route<IdParams, Band> = {
  url: "/bands/:id",
  method: "GET",
  config: { permissions: ["read:bands"], allowGuestAccess: true },
  schema: schemaRoute,
  handler,
};

export default getBand;
