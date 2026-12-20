import { bands } from "@openbts/drizzle";
import { isEGsmBand } from "@openbts/shared/contract/constants";
import { createSelectSchema } from "drizzle-orm/zod";
import type { RouteGenericInterface } from "fastify";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import db from "../../../../database/psql.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const bandSelectSchema = createSelectSchema(bands);
type Bands = z.infer<typeof bandSelectSchema>;

const schemaRoute = {
  response: {
    200: z.object({
      data: z.array(bandSelectSchema),
    }),
  },
};

const bandsQuery = db.query.bands.findMany().prepare("bands_all");

async function handler(_req: FastifyRequest, res: ReplyPayload<JSONBody<Bands[]>>) {
  const bands = await bandsQuery.execute();
  return res.send({ data: bands.filter((band) => !isEGsmBand(band)) });
}

const getBands: Route<RouteGenericInterface, Bands[]> = {
  url: "/bands",
  method: "GET",
  config: { permissions: ["read:bands"], allowGuestAccess: true },
  schema: schemaRoute,
  handler,
};

export default getBands;
