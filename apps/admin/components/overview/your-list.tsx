import { Button } from "@autoverse/ui";
import Form from "next/form";
import { FilterGo } from "../filter-go";
import { NativeSelect } from "../../app/leads/inbox/native-select";
import { PLATFORM_ROLES, ROLE_LABELS, type StaffArea } from "../../lib/auth/roles";
import { overviewCopy } from "../../lib/overview/copy";
import { LISTS, type TodoLine } from "../../lib/overview/todo";
import { Panel, PanelLine } from "./panel";
import { TodoList } from "./todo-list";

// The design's "Your list": one line for each thing to do, the whole line a link to the page that lists
// it. An owner can look at another role's list; it is still made of what the owner may read.

const copy = overviewCopy;
type Role = (typeof PLATFORM_ROLES)[number];

export function YourList({
  role,
  mine,
  lines,
  failed,
}: {
  /** Whose list it is, and who is looking. */
  role: Role;
  mine: Role;
  lines: readonly TodoLine[];
  failed: readonly StaffArea[];
}) {
  const other = role === mine ? null : ROLE_LABELS[role];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Nothing to do is said only when everything on the list could be read, and there is a list. */}
        <p className="font-semibold">
          {lines.length === 0 && (failed.length > 0 || LISTS[role].length === 0)
            ? null
            : other
              ? copy.helloAs(other, lines.length)
              : copy.hello(lines.length)}
        </p>
        {mine === "superadmin" ? <SeeAs role={role} /> : null}
      </div>
      <Panel
        id="overview-list"
        title={other ? copy.list.titleAs(other) : copy.list.title}
        beside={<span className="text-admin-ink-muted text-xs">{copy.list.note}</span>}
      >
        {failed.length > 0 ? <PanelLine failed>{copy.list.failed(failed)}</PanelLine> : null}
        {lines.length > 0 ? (
          <TodoList lines={lines} />
        ) : failed.length > 0 ? null : (
          <PanelLine>{LISTS[role].length > 0 ? copy.list.clear : copy.list.none}</PanelLine>
        )}
      </Panel>
    </>
  );
}

/** A form, so it works before any script runs. */
export function SeeAs({ role }: { role: Role }) {
  return (
    <Form action="/" className="flex flex-wrap items-end gap-2 max-sm:flex-1" title={copy.as.note}>
      <NativeSelect
        label={copy.as.label}
        showLabel
        name="as"
        defaultValue={role}
        options={PLATFORM_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
      />
      <FilterGo values={{ as: role }}>
        <Button type="submit" size="sm" variant="secondary" className="min-h-11">
          {copy.as.show}
        </Button>
      </FilterGo>
    </Form>
  );
}
