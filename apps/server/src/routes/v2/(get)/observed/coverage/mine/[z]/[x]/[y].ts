import { coverageTileQuerySchema, tileParamsSchema } from "@openbts/shared/contract";
import type { CoverageTileQuery, TileParams } from "@openbts/shared/contract";
import { or } from "drizzle-orm";
import type { FastifyReply } from "fastify";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import { ErrorResponse } from "../../../../../../../../errors.js";
import { assertObservationsOn } from "../../../../../../../../features/observed/access.js";
import { isCellOfPublicStation, isOwnObservedCell, isPublicObservedCell } from "../../../../../../../../features/observed/cells/visibility.js";
import { loadCoverageTile, loadNsaCoverageTile } from "../../../../../../../../features/observed/tiles/coverage.js";
import { PRIVATE_TILE_CACHE, VECTOR_TILE_TYPE, tileOf, withTileHeaders } from "../../../../../../../../features/observed/tiles/vectorTiles.js";
import type { Route } from "../../../../../../../../interfaces/routes.interface.js";

type RequestData = { Params: TileParams; Querystring: CoverageTileQuery };

const schemaRoute = {
  summary: "Get a coverage tile with your own sites",
  description:
    "The coverage tile of `GET /observed/coverage/{z}/{x}/{y}` with the cells you may see counted: those matched to a station " +
    "in a country whose observations are public, those of public estimated sites, and those of the estimated sites you measured, public or not. " +
    "When you measured one base station of a group, the cells of the whole group count. " +
    "With `nsaCellIds` you get the same squares as in the public tile. " +
    "`GET /observed/coverage/mine/tilejson` describes the fields.",
  params: tileParamsSchema,
  querystring: coverageTileQuerySchema,
  produces: [VECTOR_TILE_TYPE],
  response: { 200: z.file() },
};
const errorReasons = {
  400: "You sent both `observedCellIds` and `nsaCellIds`, or neither, or another parameter is invalid.",
  403: "Observed data is switched off and you are not an administrator.",
};

async function handler(req: FastifyRequest<RequestData>, res: FastifyReply) {
  const userId = req.userSession?.user.id;
  if (userId === undefined) throw new ErrorResponse("UNAUTHORIZED");

  await assertObservationsOn(req);
  const { observedCellIds = [], nsaCellIds } = req.query;
  const tile = nsaCellIds
    ? await loadNsaCoverageTile(tileOf(req.params), nsaCellIds, isCellOfPublicStation())
    : await loadCoverageTile(tileOf(req.params), observedCellIds, or(isPublicObservedCell(), isOwnObservedCell(userId)));
  return withTileHeaders(res, PRIVATE_TILE_CACHE).send(tile);
}

const getMyCoverageTile: Route<RequestData, Buffer> = {
  url: "/observed/coverage/mine/:z/:x/:y",
  method: "GET",
  config: { permissions: ["read:observations"], callers: ["app", "session"], errorReasons },
  schema: schemaRoute,
  handler,
};

export default getMyCoverageTile;
