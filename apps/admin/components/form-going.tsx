"use client";

import { useFormStatus } from "react-dom";
import { useGoing } from "./shell/going";

/** Inside a next/form: its page is on the way. */
export function FormGoing() {
  useGoing(useFormStatus().pending, null);
  return null;
}
