import { cache } from "react";
import type { StaffMember } from "../auth/decide";
import { requestLogger, serverClient } from "../auth/server";
import { readSections } from "./sections";

/** The alerts and the changes, read once for each request: the figures count the alerts the panel lists. */
export const requestSections = cache(async (staff: StaffMember) =>
  readSections(await serverClient(), staff, await requestLogger()),
);
