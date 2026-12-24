import { observedNsaCellListQuerySchema, observedNsaCellListSchema } from "@openbts/shared/contract";
import type { ObservedNsaCellList, ObservedNsaCellListQuery } from "@openbts/shared/contract";
import type { FastifyRequest } from "fastify/types/request.js";

import { assertObservationsOn } from "../../../../features/observed/access.js";
import { stationCellsVisibleTo } from "../../../../features/observed/cells/visibility.js";
import { findObservedNsaCells } from "../../../../features/observed/nsaCells/read.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const schemaRoute = {
  summary: "List measured 5G NSA cells",
  description:
    "The 5G NSA cells of these stations that phones measured, sorted by `cellId`. A phone in 5G NSA reports the channel and PCI of its NR carrier " +
    "but no cell id, so a cell is recognized by its `arfcn` and `pci` on its operator's network. A measured square counts for it when:\n\n" +
    "- it is within 10 km of the station\n" +
    "- no other station of the operator with a 5G cell of the same `arfcn` and `pci` is closer\n" +
    "- a phone passed through it on that network. Stops and the ends of trips do not count as passing through\n\n" +
    "Cells without such a square are not listed. You get the cells of stations in countries whose observations are public, " +
    "as an editor also those in the countries of your grants, and as an administrator every cell. " +
    "Draw the squares with `nsaCellIds` in `GET /observed/coverage/{z}/{x}/{y}`. " +
    "Editors and administrators draw those of other countries with `GET /observed/coverage/staff/{z}/{x}/{y}`.",
  querystring: observedNsaCellListQuerySchema,
  response: {
    200: observedNsaCellListSchema,
  },
};
const errorReasons = {
  403: "Observed data is switched off and you are not an administrator.",
};
type ReqQuery = { Querystring: ObservedNsaCellListQuery };

async function handler(req: FastifyRequest<ReqQuery>, res: ReplyPayload<JSONBody<ObservedNsaCellList>>) {
  res.header("Cache-Control", "private, no-store");
  await assertObservationsOn(req);
  return res.send({ data: await findObservedNsaCells(req.query.stationIds, await stationCellsVisibleTo(req)) });
}

const getObservedNsaCells: Route<ReqQuery, ObservedNsaCellList> = {
  url: "/observed/nsa-cells",
  method: "GET",
  config: { permissions: ["read:observations"], allowGuestAccess: true, errorReasons },
  schema: schemaRoute,
  handler,
};

export default getObservedNsaCells;
