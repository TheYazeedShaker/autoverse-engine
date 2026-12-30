import { cache } from "react";
import type { StaffMember } from "../auth/decide";
import { requestLogger, serverClient } from "../auth/server";
import { readAlerts, readSections } from "./sections";

/** The alerts, read once for each request: the top bar's bell and the Overview show the same ones. */
export const requestAlerts = cache(async () =>
  readAlerts(await serverClient(), await requestLogger()),
);

/** The alerts and the changes, read once for each request: the figures count the alerts the panel lists. */
export const requestSections = cache(async (staff: StaffMember) =>
  readSections(await serverClient(), staff, await requestLogger(), requestAlerts),
);
