import { AREA_LABELS, PLATFORM_ROLES, ROLE_LABELS, STAFF_AREAS } from "../../lib/auth/roles";
import { roleAccessCopy as copy } from "./copy";
import { roleAreas, type Access, type RoleMatrix } from "./role-access-data";

const WORD: Record<Access, string> = { rw: copy.change, r: copy.view, none: copy.none };

// What each role can see: the owner's role x area table, read only. A table from xl, where eleven
// columns fit; below that, one short block per role, so nothing scrolls sideways. CSS shows one of the
// two and the other is display:none, as DenseTable does. Every cell is a word, never a colour alone.
export async function RoleAccess({ matrix: loading }: { matrix: Promise<RoleMatrix | null> }) {
  const matrix = await loading;
  if (!matrix) {
    return (
      <p
        role="alert"
        className="border-admin-line bg-admin-panel text-admin-ink-muted text-dense rounded-lg border px-4 py-4"
      >
        {copy.failed}
      </p>
    );
  }
  return <RoleAccessTable matrix={matrix} />;
}

export function RoleAccessTable({ matrix }: { matrix: RoleMatrix }) {
  const areas = roleAreas(matrix);
  return (
    <section
      aria-labelledby="role-access"
      className="border-admin-line bg-admin-panel text-admin-ink flex flex-col rounded-lg border"
    >
      <div className="flex flex-wrap items-baseline gap-3 px-4 py-3">
        <h2 id="role-access" className="text-dense font-semibold">
          {copy.title}
        </h2>
        <p className="text-admin-ink-muted text-dense">{copy.subtitle}</p>
      </div>

      <table className="text-dense hidden w-full table-fixed border-collapse xl:table">
        <caption className="sr-only">{copy.title}</caption>
        <thead>
          <tr>
            {[copy.area, ...PLATFORM_ROLES.map((role) => ROLE_LABELS[role])].map((label) => (
              <th
                key={label}
                scope="col"
                className="border-admin-line text-admin-ink-muted border-y px-2 py-2 text-start text-xs font-semibold first:ps-4"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {STAFF_AREAS.map((area) => (
            <tr key={area} className="border-admin-line border-b">
              <th scope="row" className="py-2 ps-4 pe-2 text-start font-semibold">
                {AREA_LABELS[area]}
              </th>
              {PLATFORM_ROLES.map((role) => {
                const access = matrix[role][area];
                return (
                  <td
                    key={role}
                    className={
                      access === "rw" ? "px-2 py-2 font-semibold" : "text-admin-ink-muted px-2 py-2"
                    }
                  >
                    {access === "none" ? (
                      <>
                        <span aria-hidden="true">–</span>
                        <span className="sr-only">{copy.none}</span>
                      </>
                    ) : (
                      WORD[access]
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <ul aria-label={copy.title} className="border-admin-line flex flex-col border-t xl:hidden">
        {PLATFORM_ROLES.map((role) => {
          const { change, view } = areas[role];
          return (
            <li
              key={role}
              className="border-admin-line text-dense flex flex-col gap-1 border-b px-4 py-3"
            >
              <span className="font-semibold">{ROLE_LABELS[role]}</span>
              {change.length > 0 ? <span>{`${copy.change}: ${change.join(", ")}`}</span> : null}
              {view.length > 0 ? (
                <span className="text-admin-ink-muted">{`${copy.view}: ${view.join(", ")}`}</span>
              ) : null}
            </li>
          );
        })}
      </ul>

      <ul className="text-admin-ink-muted flex flex-col gap-1 px-4 py-3 text-xs">
        {copy.rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </section>
  );
}
