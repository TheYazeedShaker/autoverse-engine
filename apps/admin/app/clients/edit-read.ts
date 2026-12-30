import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readCommercial, type Read } from "../../lib/commercial/read";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import type { Logger } from "../../lib/log";
import { mayRead } from "../../lib/overview/read";

// What a client's forms start from (public.admin_client_to_edit): the client as it is, why it can't be
// archived, the brands nobody has, and its people with their addresses. Only for who may change clients.

const text = z.string().nullable();
const time = z.string().nullable();
const role = z.enum(["owner", "creator", "viewer"]);
export type ClientRole = z.output<typeof role>;

export const ClientToEdit = z.object({
  client: z.object({
    id: z.string(),
    name: z.string(),
    name_ar: text,
    kind: z.enum(["client", "internal"]),
    country: text,
    currency: z.enum(["USD", "EGP"]),
    billing_email: text,
    notes: text,
    /** The notes hold an amount this person may not see. */
    notes_withheld: z.boolean(),
    updated_at: z.string(),
  }),
  currency_fixed: z.boolean(),
  archived: z.boolean(),
  archive_waits_for: z.array(z.enum(["ours", "contract", "people"])),
  brands: z.array(
    z.object({
      brand_id: z.string(),
      market: text,
      studio_cars: z.number().int().nonnegative(),
      picked: z.boolean(),
      contact: z.object({
        contact_name: text,
        contact_email: text,
        notes: text,
        notes_withheld: z.boolean(),
        updated_at: time,
      }),
    }),
  ),
  free_brands: z.array(z.string()),
  people: z.array(
    z.object({
      user_id: z.string(),
      name: text,
      email: text,
      role,
      status: z.enum(["invited", "active"]),
      last_sign_in_at: time,
    }),
  ),
  seats: z.object({ allowed: z.number().nonnegative().nullable(), used: z.number().nonnegative() }),
});
export type ClientToEdit = z.output<typeof ClientToEdit>;

const readClientToEdit = (supabase: SupabaseClient, id: string, log: Logger) =>
  readCommercial(
    "admin_client_to_edit",
    ClientToEdit,
    log,
    async (deadline) =>
      await supabase
        .rpc("admin_client_to_edit", { p_org_id: id })
        .retry(false)
        .abortSignal(deadline),
  );

/** Whether this person may change clients here: the switch, then the role. */
export async function mayChangeClients(staff: StaffMember): Promise<boolean> {
  if (!(await isFlagEnabled(FLAGS.adminClientsEdit, ADMIN_DISTINCT_ID))) return false;
  return (
    (await mayRead(await serverClient(), staff, "clients", await requestLogger(), "w")) === true
  );
}

/** null: this person changes nothing here, and nothing is asked. */
export async function requestToEdit(
  staff: StaffMember,
  id: string,
): Promise<Read<ClientToEdit> | null> {
  if (!(await mayChangeClients(staff))) return null;
  return readClientToEdit(await serverClient(), id, await requestLogger());
}
