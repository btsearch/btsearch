import type { FastifyRequest } from "fastify";

import { ErrorResponse } from "../../errors.js";
import { getRuntimeSettings } from "../../lib/runtimeSettings.js";
import { isAppClient } from "../../plugins/auth/appClient.js";
import { type ActorAccess, accessFromRequest } from "../access/access.js";
import { hasStaffPermission } from "../access/staff.js";

const staffAccessByRequest = new WeakMap<FastifyRequest, Promise<ActorAccess | null>>();

export function ownDataUserId(req: FastifyRequest): string | null {
  if (req.apiToken) return null;
  if (req.oauthToken && !isAppClient(req.oauthToken.clientId)) return null;
  return req.userSession?.user?.id ?? null;
}

export function staffAccessOf(req: FastifyRequest): Promise<ActorAccess | null> {
  const cached = staffAccessByRequest.get(req);
  if (cached) return cached;

  const pending = hasStaffPermission(req, { observations: ["moderate"] }).then((isStaff) => (isStaff ? accessFromRequest(req) : null));
  staffAccessByRequest.set(req, pending);
  return pending;
}

export async function assertObservationsOn(req: FastifyRequest): Promise<void> {
  if (getRuntimeSettings().observationsEnabled) return;
  if (!(await hasStaffPermission(req, { observations: ["manage"] }))) throw new ErrorResponse("FEATURE_DISABLED");
}

export function assertPublicObservationsOn(): void {
  if (!getRuntimeSettings().observationsEnabled) throw new ErrorResponse("FEATURE_DISABLED");
}

export async function assertModeratesObservations(req: FastifyRequest): Promise<void> {
  if (!(await hasStaffPermission(req, { observations: ["moderate"] }))) throw new ErrorResponse("INSUFFICIENT_PERMISSIONS");
}
