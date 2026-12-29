"use client";

import { useState, type ReactNode } from "react";

/** The first rows of a table, and a button for the rest. The rows come drawn from the server. */
export function ShowAll({
  first,
  rest,
  more,
  fewer,
  columns,
}: {
  first: ReactNode;
  rest: ReactNode;
  more: string;
  fewer: string;
  columns: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tbody>{first}</tbody>
      {open ? <tbody>{rest}</tbody> : null}
      <tbody>
        <tr>
          <td colSpan={columns}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus min-h-11 w-full px-4 text-start text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2"
            >
              {open ? fewer : more}
            </button>
          </td>
        </tr>
      </tbody>
    </>
  );
}
