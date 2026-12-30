import { Suspense } from "react";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { RECORD } from "../../../lib/shell/shapes";
import { requestCars } from "../../../lib/cars/car-map";
import { OLDER_STATUSES } from "../lead-words";
import { leadsHref, olderKey, type LeadsQuery } from "../query";
import { rowMaker } from "../rows";
import { addOlderNote, revealOlderContact, setOlderStatus } from "./actions";
import { detailCopy } from "./copy";
import { readOlderLead } from "./inbox-read";
import { LeadDetail } from "./lead-detail";
import { Failure, toEntry } from "./one-lead";

// One older request, behind admin_older_leads: a new lead's page with what an older one has. It is never
// exported: it kept no record of consent (D22). Its car is named as the list names it.

interface Props {
  staff: StaffMember;
  id: number;
  query: LeadsQuery;
}

export function OneOlderLead(props: Props) {
  return (
    <Suspense
      key={props.id}
      fallback={<AreaSkeleton area="leads" label={detailCopy.loading} parts={RECORD} />}
    >
      <Lead {...props} />
    </Suspense>
  );
}

async function Lead({ staff, id, query }: Props) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [read, { map, linked }] = await Promise.all([
    readOlderLead(supabase, id, log),
    requestCars(staff),
  ]);
  if (read.kind !== "ok")
    return (
      <Failure
        kind={read.kind}
        retry={leadsHref(query, query.page, olderKey(id))}
        missing={detailCopy.olderMissing}
      />
    );
  const lead = read.data;
  const { brand, car, trim } = rowMaker(map.state === "ok" ? map.sides : [], linked).fromOlder({
    ...lead,
    source: "legacy-configurator",
    legacy_id: String(lead.id),
    legacy_kind: lead.type ?? "",
    legacy_status: lead.status,
    has_notes: false,
    consent_recorded: false,
    total_count: 1,
  });
  return (
    <LeadDetail
      lead={{
        id: String(lead.id),
        name: lead.full_name,
        phoneMasked: lead.phone_masked,
        emailMasked: lead.email_masked,
        city: lead.city,
        type: lead.type,
        brand: brand.name,
        model: car?.name ?? null,
        trim,
        source: lead.source_host,
        status: lead.status,
        createdAt: lead.created_at,
        preferredTime: lead.preferred_date,
        reference: null,
        consent: null,
        answers: lead.answers_withheld ? "withheld" : lead.answers ? { text: lead.answers } : null,
        timeline: lead.timeline.map((t) => toEntry({ ...t, source: null, by_staff: true })),
      }}
      backHref={leadsHref(query, query.page)}
      statuses={OLDER_STATUSES}
      reveal={lead.can_reveal ? revealOlderContact : undefined}
      actions={
        lead.can_work
          ? { setStatus: setOlderStatus.bind(null, lead.status), addNote: addOlderNote }
          : undefined
      }
    />
  );
}
