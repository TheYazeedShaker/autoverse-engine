import { cache } from "react";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { readClients } from "./read";

/** Every client, read once for each request, however many parts of the page ask. */
export const requestClients = cache(async () =>
  readClients(await serverClient(), await requestLogger()),
);
