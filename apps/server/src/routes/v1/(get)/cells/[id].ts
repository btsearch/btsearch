import { bands, cells, lteCells, nrCells, stations, umtsCells } from "@openbts/drizzle";
import { sql } from "drizzle-orm";
import { createSelectSchema } from "drizzle-orm/zod";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import db from "../../../../database/psql.js";
import { ErrorResponse } from "../../../../errors.js";
import { legacyGsmCellSchema, loadLegacyGsmBands, toLegacyCell } from "../../../../features/cells/legacyGsm.js";
import { disabledCountryFeatures, getStationCountryFeatures } from "../../../../features/stations/countryFeatures.js";
import { toLegacyCellDetails } from "../../../../features/stations/serialize.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { IdParams, JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const cellsSchema = createSelectSchema(cells).omit({ band_id: true });
const stationsSchema = createSelectSchema(stations).omit({ ran_host_station_id: true });
const bandsSchema = createSelectSchema(bands);
const umtsCellsSchema = createSelectSchema(umtsCells).omit({ cell_id: true });
const lteCellsSchema = createSelectSchema(lteCells).omit({ cell_id: true });
const nrCellsSchema = createSelectSchema(nrCells).omit({ cell_id: true });
const cellDetailsSchema = z.union([legacyGsmCellSchema, umtsCellsSchema, lteCellsSchema, nrCellsSchema]).nullable();
const schemaRoute = {
  params: z.object({
    id: z.coerce.number<number>(),
  }),
  response: {
    200: z.object({
      data: cellsSchema
        .extend({
          station: stationsSchema,
          band: bandsSchema,
        })
        .extend({ details: cellDetailsSchema }),
    }),
  },
};

type ResponseData = z.infer<typeof cellsSchema> & {
  station: z.infer<typeof stationsSchema>;
  band: z.infer<typeof bandsSchema>;
  details: z.infer<typeof cellDetailsSchema>;
};

const cellByIdQuery = db.query.cells
  .findFirst({
    where: { id: sql.placeholder("id"), station: { status: "published" } },
    with: { station: true, band: true, gsm: true, umts: true, lte: true, nr: true },
  })
  .prepare("cell_by_id");

async function handler(req: FastifyRequest<IdParams>, res: ReplyPayload<JSONBody<ResponseData>>) {
  const { id } = req.params;

  const cell = await cellByIdQuery.execute({ id });
  if (!cell) throw new ErrorResponse("NOT_FOUND");

  const [featuresByStation, gsmBands] = await Promise.all([getStationCountryFeatures([cell.station_id]), loadLegacyGsmBands([cell])]);
  const { gsm, umts, lte, nr, ...rest } = toLegacyCell(cell, gsmBands);
  const features = featuresByStation.get(rest.station_id) ?? disabledCountryFeatures;
  const mapped: ResponseData = {
    ...rest,
    details: toLegacyCellDetails({ gsm, umts, lte, nr }, features),
  };

  return res.send({ data: mapped });
}

const getCell: Route<IdParams, ResponseData> = {
  url: "/cells/:id",
  method: "GET",
  config: { permissions: ["read:cells"], allowGuestAccess: true },
  schema: schemaRoute,
  handler,
};

export default getCell;
