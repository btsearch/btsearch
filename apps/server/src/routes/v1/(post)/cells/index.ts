import { cells, lteCells, nrCells, stations, umtsCells } from "@openbts/drizzle";
import { eq } from "drizzle-orm";
import { createInsertSchema, createSelectSchema } from "drizzle-orm/zod";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import { LEGACY_COUNTRY_CODE } from "../../../../constants.js";
import db from "../../../../database/psql.js";
import { ErrorResponse } from "../../../../errors.js";
import { defineScope } from "../../../../features/access/scope.js";
import { auditContextFromRequest, loadCellSnapshot, runAuditedOperation } from "../../../../features/audit/index.js";
import { validateCellBandsInCountry } from "../../../../features/cells/arfcnValidation.js";
import {
  checkCellDuplicate,
  checkPciDuplicate,
  getOperatorIdForStation,
  lockAndCheckStoredCells,
} from "../../../../features/cells/duplicateCheck.js";
import {
  fromLegacyCell,
  legacyGsmCellSchema,
  legacyGsmInsertSchema,
  loadLegacyGsmBands,
  toLegacyCell,
} from "../../../../features/cells/legacyGsm.js";
import { NORMAL_RATS, type RATInsertDetails, insertRATCellDetailsReturning, isNormalRat } from "../../../../features/cells/ratCellPersistence.js";
import { normalRatInsertSchemaMap } from "../../../../features/cells/ratCellSchemas.js";
import { queueStationCellsChangedNotification } from "../../../../features/notifications/stationCellChanges.js";
import { disabledCountryFeatures, getStationCountryFeatures } from "../../../../features/stations/countryFeatures.js";
import { assertCanMutateStationCells } from "../../../../features/stations/status.js";
import { makeDetailsRatRefine } from "../../../../features/submissions/helpers.js";
import type { ReplyPayload } from "../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../interfaces/routes.interface.js";

const cellsSelectSchema = createSelectSchema(cells);
const umtsCellsSchema = createSelectSchema(umtsCells).omit({ cell_id: true });
const lteCellsSchema = createSelectSchema(lteCells).omit({ cell_id: true });
const nrCellsSchema = createSelectSchema(nrCells).omit({ cell_id: true });
const cellDetailsSchema = z.union([legacyGsmCellSchema, umtsCellsSchema, lteCellsSchema, nrCellsSchema]).nullable();
const cellsInsertSchema = createInsertSchema(cells)
  .omit({
    createdAt: true,
    updatedAt: true,
  })
  .extend({ rat: z.enum(NORMAL_RATS) })
  .strict();

const requestSchema = cellsInsertSchema
  .extend({ details: z.unknown().optional() })
  .superRefine(makeDetailsRatRefine({ ...normalRatInsertSchemaMap, GSM: legacyGsmInsertSchema }));

type ReqWithDetails = { Body: z.infer<typeof requestSchema> };

type ResponseData = z.infer<typeof cellsSelectSchema> & { details: z.infer<typeof cellDetailsSchema> };
const schemaRoute = {
  body: requestSchema,
  response: {
    200: z.object({
      data: cellsSelectSchema.extend({ details: cellDetailsSchema }),
    }),
  },
};

async function handler(req: FastifyRequest<ReqWithDetails>, res: ReplyPayload<JSONBody<ResponseData>>) {
  const [station, gsmBands] = await Promise.all([
    db.query.stations.findFirst({ where: { id: req.body.station_id } }),
    loadLegacyGsmBands([req.body]),
  ]);
  if (!station) throw new ErrorResponse("NOT_FOUND");
  assertCanMutateStationCells(station);
  const body = fromLegacyCell(req.body, gsmBands);

  try {
    if (body.details && body.station_id) {
      const operatorId = await getOperatorIdForStation(body.station_id);
      if (operatorId) await checkCellDuplicate(db, { rat: body.rat, details: body.details as Record<string, unknown> }, operatorId);
    }

    if (body.details && body.station_id && body.band_id) {
      await checkPciDuplicate(body.station_id, {
        rat: body.rat,
        bandId: body.band_id,
        details: body.details as { pci?: number | null; earfcn?: number | null; arfcn?: number | null },
        sectorId: body.sector_id,
      });
    }

    await validateCellBandsInCountry([{ rat: body.rat, band_id: body.band_id, details: body.details }], LEGACY_COUNTRY_CODE);

    const { details: requestedDetails, ...cellData } = body;
    const created = await runAuditedOperation(auditContextFromRequest(req), { kind: "cells.create" }, async (tx, audit) => {
      const [inserted] = await tx.insert(cells).values(cellData).returning();
      if (!inserted) throw new ErrorResponse("FAILED_TO_CREATE");
      const featuresByStation = await getStationCountryFeatures([inserted.station_id], tx);
      const features = featuresByStation.get(inserted.station_id) ?? disabledCountryFeatures;

      if (requestedDetails && isNormalRat(inserted.rat))
        await insertRATCellDetailsReturning(tx, inserted.rat, inserted.id, requestedDetails as RATInsertDetails, features);
      await lockAndCheckStoredCells(tx, { cellIds: [inserted.id], stationId: null });

      const snapshot = await loadCellSnapshot(tx, inserted.id);
      if (!snapshot) throw new ErrorResponse("FAILED_TO_CREATE");

      await tx.update(stations).set({ updatedAt: new Date() }).where(eq(stations.id, inserted.station_id));
      await audit.log({
        entity: "cells",
        op: "create",
        recordId: inserted.id,
        stationId: inserted.station_id,
        old: null,
        new: snapshot,
      });
      return toLegacyCell(snapshot, gsmBands) as ResponseData;
    });

    queueStationCellsChangedNotification({ stationId: created.station_id, counts: { added: 1 } });

    return res.send({ data: created });
  } catch (error) {
    if (error instanceof ErrorResponse) throw error;
    throw new ErrorResponse("FAILED_TO_CREATE", { cause: error });
  }
}

const createCell: Route<ReqWithDetails, ResponseData> = {
  url: "/cells",
  method: "POST",
  config: { permissions: ["create:cells"], scope: defineScope<ReqWithDetails>((req) => ({ stationIds: [req.body.station_id] })) },
  schema: schemaRoute,
  handler,
};

export default createCell;
