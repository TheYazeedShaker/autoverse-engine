import { Opener } from "../../../app/analytics/parts";
import type { StaffMember } from "../../../lib/auth/decide";
import { ROLE_LABELS, type PLATFORM_ROLES } from "../../../lib/auth/roles";
import { overviewCopy } from "../../../lib/overview/copy";
import { v2Copy } from "../../../lib/overview/copy-v2";
import { loadHome } from "../../../lib/overview/home";
import { VIEWS } from "../../../lib/overview/roles";
import { AREA_OF, linesOf } from "../../../lib/overview/todo";
import { Panel, PanelLine } from "../panel";
import { TodoList } from "../todo-list";

const copy = v2Copy.needs;
const SHOWN = 5;

/** What needs doing, the most urgent first: five lines, and the rest behind one press. */
export async function NeedsYou({
  staff,
  role,
}: {
  staff: StaffMember;
  role: (typeof PLATFORM_ROLES)[number];
}) {
  const home = await loadHome(staff);
  const { needs } = VIEWS[role];
  const lines = linesOf(needs, home.facts);
  const failed = home.failed.filter((area) => needs.some((l) => AREA_OF[l] === area));
  const other = role === staff.role ? null : ROLE_LABELS[role];
  const rest = lines.slice(SHOWN);
  return (
    <Panel
      id="overview-needs"
      title={other ? copy.titleAs(other) : copy.title}
      beside={
        <span className="text-admin-ink-muted ms-auto tabular-nums">{lines.length || null}</span>
      }
    >
      {failed.length > 0 ? <PanelLine failed>{overviewCopy.list.failed(failed)}</PanelLine> : null}
      {lines.length > 0 ? (
        <TodoList lines={lines.slice(0, SHOWN)} />
      ) : failed.length > 0 ? null : (
        <PanelLine>{other ? copy.clearAs(other) : copy.clear}</PanelLine>
      )}
      {rest.length > 0 ? (
        <details className="group border-admin-line border-t">
          <summary className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 cursor-pointer items-center px-4 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2">
            <Opener>{copy.more(rest.length)}</Opener>
          </summary>
          <TodoList lines={rest} />
        </details>
      ) : null}
    </Panel>
  );
}
