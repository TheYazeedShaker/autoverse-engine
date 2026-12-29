import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, requireConfig, serverClient } from "../../lib/auth/server";
import { usersCopy as copy } from "./copy";
import { readUsers } from "./read-users";
import { roleAreas, type RoleMatrix } from "./role-access-data";
import { staffAdminReady } from "./staff-admin";
import { UsersPanel } from "./users-panel";

// The list, read on the server for each request. The function is asked whether it is there only for an
// owner, the one role it serves.
export async function Users({
  staff,
  matrix,
}: {
  staff: StaffMember;
  matrix: Promise<RoleMatrix | null>;
}) {
  const log = await requestLogger();
  const canManage = staff.role === "superadmin";
  const [list, access, ready] = await Promise.all([
    readUsers(await serverClient(), staff.userId, log),
    matrix,
    canManage ? staffAdminReady(requireConfig(), log) : Promise.resolve(false),
  ]);
  if (!list) {
    return (
      <UsersMessage>
        <span role="alert">{copy.listFailed}</span>
      </UsersMessage>
    );
  }
  return (
    <UsersPanel
      users={list.users}
      accounts={list.accounts}
      areas={access && roleAreas(access)}
      canManage={canManage}
      ready={ready}
    />
  );
}

export function UsersMessage({ children }: { children: React.ReactNode }) {
  return (
    <section
      aria-labelledby="users-message"
      className="border-admin-line bg-admin-panel text-admin-ink text-dense flex flex-col rounded-lg border"
    >
      <h2 id="users-message" className="px-4 py-3 font-semibold">
        {copy.title}
      </h2>
      <p className="border-admin-line text-admin-ink-muted border-t px-4 py-4">{children}</p>
    </section>
  );
}
