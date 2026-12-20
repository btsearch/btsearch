import { cells, gsmCells, lteCells, nrCells, stations, umtsCells } from "@openbts/drizzle";
import { eq } from "drizzle-orm";
import { createSelectSchema, createUpdateSchema } from "drizzle-orm/zod";
import type { FastifyRequest } from "fastify/types/request.js";
import { z } from "zod/v4";

import { LEGACY_COUNTRY_CODE } from "../../../../../../constants.js";
import db from "../../../../../../database/psql.js";
import { ErrorResponse } from "../../../../../../errors.js";
import { defineScope } from "../../../../../../features/access/scope.js";
import { auditContextFromRequest, loadCellSnapshots, runAuditedOperation } from "../../../../../../features/audit/index.js";
import { validateCellBandsInCountry } from "../../../../../../features/cells/arfcnValidation.js";
import { checkCellDuplicatesBatch, checkPciDuplicates, lockAndCheckStoredCells } from "../../../../../../features/cells/duplicateCheck.js";
import {
  fromLegacyCell,
  legacyGsmCellSchema,
  legacyGsmFields,
  loadLegacyGsmBands,
  toLegacyCell,
} from "../../../../../../features/cells/legacyGsm.js";
import { loadExtraCodes } from "../../../../../../features/cells/networkWrites.js";
import {
  NORMAL_RATS,
  type RATUpdateDetails,
  isNormalRat,
  updateRATCellDetailsReturning,
} from "../../../../../../features/cells/ratCellPersistence.js";
import {
  assertCellUpdateFitsStoredRat,
  assertCellUpdateSetsNoNsaFields,
  gsmNullableFields,
  lteNullableFields,
  nrExtendFields,
  umtsNullableFields,
  withNsaFieldsCleared,
} from "../../../../../../features/cells/ratCellSchemas.js";
import { queueStationCellsChangedNotification } from "../../../../../../features/notifications/stationCellChanges.js";
import { disabledCountryFeatures, getStationCountryFeatures } from "../../../../../../features/stations/countryFeatures.js";
import { assertCanMutateStationCells } from "../../../../../../features/stations/status.js";
import { makeDetailsRatRefine, validateCellDuplicates } from "../../../../../../features/submissions/helpers.js";
import type { ReplyPayload } from "../../../../../../interfaces/fastify.interface.js";
import type { JSONBody, Route } from "../../../../../../interfaces/routes.interface.js";

const cellsUpdateSchema = createUpdateSchema(cells)
  .omit({
    createdAt: true,
    updatedAt: true,
  })
  .extend({ rat: z.enum(NORMAL_RATS).optional() })
  .strict();
const cellsSelectSchema = createSelectSchema(cells);
const gsmCellsSelectSchema = legacyGsmCellSchema.strict();
const umtsCellsSelectSchema = createSelectSchema(umtsCells).omit({ cell_id: true }).strict();
const lteCellsSelectSchema = createSelectSchema(lteCells).omit({ cell_id: true }).strict();
const nrCellsSelectSchema = createSelectSchema(nrCells).omit({ cell_id: true }).strict();
const cellDetailsSchema = z.union([gsmCellsSelectSchema, umtsCellsSelectSchema, lteCellsSelectSchema, nrCellsSelectSchema]).optional();
const gsmCellsUpdateSchema = createUpdateSchema(gsmCells)
  .extend({
    ...gsmNullableFields,
    ...legacyGsmFields,
    lac: z.number().int().min(0).max(65535).optional(),
    cid: z.number().int().min(0).max(65535).optional(),
  })
  .strict();
const umtsCellsUpdateSchema = createUpdateSchema(umtsCells)
  .extend({ ...umtsNullableFields, rnc: z.number().int().min(0).max(65535).optional(), cid: z.number().int().min(0).max(65535).optional() })
  .strict();
const lteCellsUpdateSchema = createUpdateSchema(lteCells)
  .extend({
    tac: z.number().int().min(0).max(65535).nullable().optional(),
    enbid: z.number().int().min(0).max(1048575).optional(),
    clid: z.number().int().min(0).max(255).optional(),
    ...lteNullableFields,
  })
  .strict();
const nrCellsUpdateSchema = createUpdateSchema(nrCells).extend(nrExtendFields).strict();

const cellPatchSchema = cellsUpdateSchema
  .extend({ cell_id: z.number(), details: z.unknown().optional() })
  .superRefine(makeDetailsRatRefine({ GSM: gsmCellsUpdateSchema, UMTS: umtsCellsUpdateSchema, LTE: lteCellsUpdateSchema, NR: nrCellsUpdateSchema }));

const schemaRoute = {
  params: z.object({
    station_id: z.coerce.number<number>(),
  }),
  body: z.object({
    cells: z.array(cellPatchSchema).min(1),
  }),
  response: {
    200: z.object({
      data: z.array(cellsSelectSchema.extend({ details: cellDetailsSchema })),
    }),
  },
};

type ReqParams = { Params: z.infer<typeof schemaRoute.params> };
type ReqBody = { Body: { cells: z.infer<typeof cellPatchSchema>[] } };
type RequestData = ReqParams & ReqBody;
type ResponseData = (z.infer<typeof cellsSelectSchema> & { details: z.infer<typeof cellDetailsSchema> })[];

async function handler(req: FastifyRequest<RequestData>, res: ReplyPayload<JSONBody<ResponseData>>) {
  const { station_id } = req.params;
  const { cells: sentCells } = req.body;

  const station = await db.query.stations.findFirst({ where: { id: station_id } });
  if (!station) throw new ErrorResponse("NOT_FOUND");
  assertCanMutateStationCells(station);

  const existingCells = await db.query.cells.findMany({
    where: {
      RAW: (fields, { inArray }) =>
        inArray(
          fields.id,
          sentCells.map((c) => c.cell_id),
        ),
    },
    with: {
      gsm: { columns: { cell_id: false } },
      umts: { columns: { cell_id: false } },
      lte: { columns: { cell_id: false } },
      nr: { columns: { cell_id: false } },
    },
  });

  const gsmBands = await loadLegacyGsmBands(existingCells);
  const cellsData = sentCells.map((cell) =>
    fromLegacyCell(
      cell,
      gsmBands,
      existingCells.find((existing) => existing.id === cell.cell_id),
    ),
  );

  for (const [index, cellData] of cellsData.entries()) {
    const existing = existingCells.find((c) => c.id === cellData.cell_id);
    if (!existing || existing.station_id !== station_id) throw new ErrorResponse("NOT_FOUND");
    assertCellUpdateFitsStoredRat(existing, cellData, ["cells", index, "details"]);
    assertCellUpdateSetsNoNsaFields(existing, cellData);
  }

  const effectiveCells = cellsData.map((cellData) => {
    const existing = existingCells.find((cell) => cell.id === cellData.cell_id)!;
    const effectiveBandId = cellData.band_id ?? existing.band_id;
    const lteDetails = cellData.details as z.infer<typeof lteCellsUpdateSchema> | undefined;
    const nrDetails = cellData.details as z.infer<typeof nrCellsUpdateSchema> | undefined;
    const effectiveDetails =
      existing.rat === "LTE" ? { ...existing.lte, ...lteDetails } : existing.rat === "NR" ? { ...existing.nr, ...nrDetails } : cellData.details;
    return {
      rat: existing.rat,
      band_id: effectiveBandId,
      details: effectiveDetails,
      sector_id: cellData.sector_id !== undefined ? cellData.sector_id : existing.sector_id,
    };
  });

  validateCellDuplicates(effectiveCells);

  const allModifiedCellIds = [...new Set(cellsData.map((cellData) => cellData.cell_id))];
  const storedExtraCodes = await loadExtraCodes(db, allModifiedCellIds);

  await Promise.all([
    station.operator_id
      ? checkCellDuplicatesBatch(
          db,
          effectiveCells.map((cell, index) => ({
            rat: cell.rat,
            details: cell.details as Record<string, unknown> | undefined,
            excludeCellId: cellsData[index]?.cell_id,
            extraCodes: storedExtraCodes.get(cellsData[index]?.cell_id ?? 0) ?? [],
          })),
          station.operator_id,
          allModifiedCellIds,
        )
      : Promise.resolve(),
    validateCellBandsInCountry(
      effectiveCells.map((cell, index) => ({ ...cell, rat: cellsData[index]?.rat ?? cell.rat })),
      LEGACY_COUNTRY_CODE,
    ),
    checkPciDuplicates(
      station_id,
      effectiveCells.map((cell) => ({
        rat: cell.rat,
        bandId: cell.band_id,
        details: cell.details as { pci?: number | null; earfcn?: number | null; arfcn?: number | null } | null | undefined,
        sectorId: cell.sector_id,
      })),
      allModifiedCellIds,
    ),
  ]);

  try {
    const response = await runAuditedOperation(auditContextFromRequest(req), { kind: "cells.update" }, async (tx, audit) => {
      const featuresByStation = await getStationCountryFeatures([station_id], tx);
      const features = featuresByStation.get(station_id) ?? disabledCountryFeatures;
      const oldSnapshots = await loadCellSnapshots(tx, allModifiedCellIds);
      if (oldSnapshots.size !== allModifiedCellIds.length) throw new ErrorResponse("NOT_FOUND");

      const results: z.infer<typeof cellsSelectSchema>[] = [];

      for (const cellData of cellsData) {
        const { cell_id, details, ...patch } = cellData;
        const existing = existingCells.find((c) => c.id === cell_id)!;

        /* eslint-disable-next-line no-await-in-loop */
        const [updatedCell] = await tx
          .update(cells)
          .set({ ...patch, updatedAt: new Date() })
          .where(eq(cells.id, cell_id))
          .returning();
        if (!updatedCell) throw new ErrorResponse("FAILED_TO_UPDATE");

        if (details && isNormalRat(existing.rat)) {
          /* eslint-disable-next-line no-await-in-loop */
          const row = await updateRATCellDetailsReturning(
            tx,
            existing.rat,
            cell_id,
            withNsaFieldsCleared(existing, details as RATUpdateDetails),
            features,
          );
          if (!row)
            throw new ErrorResponse("FAILED_TO_UPDATE", {
              message: `This cell has no ${existing.rat} data assigned. Try removing the cell first and re-adding it with the actual data`,
            });
        }

        results.push(updatedCell);
      }

      await lockAndCheckStoredCells(tx, { cellIds: allModifiedCellIds, stationId: null });
      const newSnapshots = await loadCellSnapshots(tx, allModifiedCellIds);
      const response = results.map((cell) => {
        const snapshot = newSnapshots.get(cell.id);
        if (!snapshot) throw new ErrorResponse("FAILED_TO_UPDATE");
        return toLegacyCell({ ...snapshot, details: snapshot.details ?? undefined }, gsmBands) as ResponseData[number];
      });

      await tx.update(stations).set({ updatedAt: new Date() }).where(eq(stations.id, station_id));
      await audit.logMany(
        allModifiedCellIds.map((cellId) => {
          const oldSnapshot = oldSnapshots.get(cellId);
          const newSnapshot = newSnapshots.get(cellId);
          if (!oldSnapshot || !newSnapshot) throw new ErrorResponse("FAILED_TO_UPDATE");
          return {
            entity: "cells",
            op: "update",
            recordId: cellId,
            stationId: station_id,
            old: oldSnapshot,
            new: newSnapshot,
          };
        }),
      );
      return response;
    });

    queueStationCellsChangedNotification({ stationId: station_id, counts: { updated: response.length } });

    return res.send({ data: response });
  } catch (error) {
    if (error instanceof ErrorResponse) throw error;
    throw new ErrorResponse("FAILED_TO_UPDATE", { cause: error });
  }
}

const updateCells: Route<RequestData, ResponseData> = {
  url: "/stations/:station_id/cells",
  method: "PATCH",
  schema: schemaRoute,
  config: {
    permissions: ["update:cells"],
    scope: defineScope<RequestData>((req) => ({
      stationIds: [req.params.station_id, ...req.body.cells.flatMap((cell) => (cell.station_id === undefined ? [] : [cell.station_id]))],
    })),
  },
  handler,
};

export default updateCells;
