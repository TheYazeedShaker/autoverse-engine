"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useGoing } from "./shell/going";

/** Long enough to walk a list with the arrow keys, or to finish typing a date. */
const WAIT_MS = { list: 300, date: 700 } as const;

/**
 * Inside a filter's next/form: a choice is used by itself, a moment after the last change, so there is
 * nothing to press. Dates wait until both are whole; the wrong way round, the page says so. Without scripts, the button (children) is
 * there and sends the form. The form stays the same one when its answer arrives, so the focus stays where it
 * was, and its fields follow the address (values) after Back or Clear.
 */
export function FilterGo({
  values,
  children,
}: {
  /** What the address says, for each field of the form. */
  values: Record<string, string>;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  useGoing(pending, null);
  const here = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const said = JSON.stringify(values);
  const first = useRef(true);

  useEffect(() => {
    const form = here.current?.closest("form");
    if (!form) return;
    const later = (ms: number) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        if (whole(form)) form.requestSubmit();
      }, ms);
    };
    const changed = (event: Event) =>
      later(
        event.target instanceof HTMLInputElement && event.target.type === "date"
          ? WAIT_MS.date
          : WAIT_MS.list,
      );
    form.addEventListener("change", changed);
    // Something chosen before this script ran.
    if (first.current && fields(form).some((f) => f.value !== (JSON.parse(said)[f.name] ?? "")))
      later(0);
    first.current = false;
    return () => form.removeEventListener("change", changed);
  }, [said]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useLayoutEffect(() => {
    const form = here.current?.closest("form");
    // A newer choice is on its way: it stays. The first time, what was chosen before the script stays too.
    if (!form || first.current || timer.current) return;
    const now = JSON.parse(said) as Record<string, string>;
    for (const field of fields(form)) field.value = now[field.name] ?? "";
  }, [said]);

  return (
    <span ref={here} className="contents">
      <noscript>{children}</noscript>
    </span>
  );
}

const fields = (form: HTMLFormElement) =>
  [...form.elements].filter(
    (e): e is HTMLSelectElement | HTMLInputElement =>
      e instanceof HTMLSelectElement || (e instanceof HTMLInputElement && e.type === "date"),
  );

/** Every date is there or none is, each with a whole year. */
function whole(form: HTMLFormElement): boolean {
  const dates = fields(form).filter((f) => f instanceof HTMLInputElement);
  const typed = dates.map((d) => d.value);
  if (dates.some((d) => d.validity.badInput)) return false;
  if (typed.every((d) => d === "")) return !dates.some((d) => d.required);
  return typed.every((d) => d >= "2000");
}
