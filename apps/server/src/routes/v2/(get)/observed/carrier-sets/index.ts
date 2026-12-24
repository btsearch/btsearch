import { observedCarrierSetListQuerySchema, observedCarrierSetListSchema } from "@openbts/shared/contract";
import type { ObservedCarrierSetList, ObservedCarrierSetListQuery, Paging } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";

import { assertObservationsOn } from "../../../../../features/observed/access.js";
import {
  countCarrierSets,
  mergedCarrierSets,
  selectCarrierSetPage,
  toObservedCarrierSets,
} from "../../../../../features/observed/carrierSets/read.js";
import { observedCellsVisibleTo } from "../../../../../features/observed/cells/visibility.js";
import type { ReplyPayload } from "../../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../../interfaces/routes.interface.js";
import { encodeCursor, resolveOffset } from "../../../../../lib/cursor.js";

const schemaRoute = {
  summary: "List observed carrier sets",
  description:
    "The extra carriers phones used together with a primary cell: the carriers aggregated with it, and NR carriers added by dual connectivity. " +
    "Each item is one set of carriers seen at the same time, most people first, then most samples. " +
    "Sets seen on a copy of a cell are listed under the cell it copies.\n\n" +
    "One person is enough for a set to be listed, and `personCount` says how many saw it. A phone may not report every carrier it uses, so a set can be a subset of another. " +
    "You get the sets of the primary cells you may see in `GET /observed/cells`. A carrier whose cell you may not see comes without its ids and bandwidth.",
  querystring: observedCarrierSetListQuerySchema,
  response: {
    200: observedCarrierSetListSchema,
  },
};
const errorReasons = {
  400: "The `cursor` is invalid, or neither `observedSiteIds` nor `matchedStationIds` is given.",
  403: "Observed data is switched off and you are not an administrator.",
};
type ReqQuery = { Querystring: ObservedCarrierSetListQuery };

async function handler(req: FastifyRequest<ReqQuery>, res: ReplyPayload<JSONBody<ObservedCarrierSetList>>) {
  res.header("Cache-Control", "private, no-store");
  await assertObservationsOn(req);
  const { limit, includeTotal } = req.query;
  const offset = resolveOffset(req.query);

  const visible = await observedCellsVisibleTo(req);
  const sets = mergedCarrierSets(req.query, visible);
  const [rows, total] = await Promise.all([selectCarrierSetPage(sets, limit + 1, offset), includeTotal ? countCarrierSets(sets) : null]);
  const paging: Paging = { limit, nextCursor: rows.length > limit ? encodeCursor({ offset: offset + limit }) : null };
  if (total !== null) paging.total = total;

  return res.send({ data: await toObservedCarrierSets(rows.slice(0, limit), visible), paging });
}

const getObservedCarrierSets: Route<ReqQuery, ObservedCarrierSetList> = {
  url: "/observed/carrier-sets",
  method: "GET",
  config: { permissions: ["read:observations"], allowGuestAccess: true, errorReasons },
  schema: schemaRoute,
  handler,
};

export default getObservedCarrierSets;
