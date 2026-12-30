"use client";

import dynamic from "next/dynamic";

// The forms' own scripts, fetched only by somebody who opens one: the pages to look at stay as light as they are.

export const SetupForm = dynamic(() => import("./setup-form").then((m) => m.SetupForm));
export const InteractionsForm = dynamic(() =>
  import("./interactions-form").then((m) => m.InteractionsForm),
);
export const Pending = dynamic(() => import("./history").then((m) => m.Pending));
export const Versions = dynamic(() => import("./history").then((m) => m.Versions));
