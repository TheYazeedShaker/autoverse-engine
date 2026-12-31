"use client";

import { Button, type ButtonProps } from "@autoverse/ui";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { whenIdle } from "../lib/client-sdks";
import type { LeadIntent } from "../lib/lead/schema";
import type { LeadClientConfig } from "../lib/lead/config";
import { part, PartFailed, usePart } from "./on-demand";

// Lead capture on the showroom (slice 7, spec §6). One modal for the page, opened by any lead CTA
// (TopBar, hero, section header, spec drawer) with the lead type of that CTA and the model/trim of
// its context prefilled. Rendered only when the server allowed it: the `showroom_lead_capture` flag
// is on, and the brand-market has a consent text and a capture key (lib/lead/config.ts). Without
// this provider, every lead CTA renders nothing.
//
// The form itself (the modal, its validation, the bot check, the submit) is lead-form.tsx, fetched
// when a visitor first reaches for a lead CTA or once the page is idle, whichever comes first, so
// the page's first load carries only this file (D31). A press before it has arrived opens the form
// as soon as it does.

export interface LeadOpenRequest {
  type: LeadIntent;
  modelId?: string | null;
  trimId?: string | null;
}

interface LeadApi {
  open: (request: LeadOpenRequest, trigger: HTMLElement | null) => void;
  /** Fetches the form ahead of the press (a CTA is hovered, focused or touched). */
  preload: () => void;
}

/** What the form itself is given. */
export type LeadFormProps = Omit<LeadCaptureProps, "children"> & { call: LeadCall };

/** One press of a lead CTA. `seq` tells two presses of the same CTA apart. */
export interface LeadCall {
  request: LeadOpenRequest;
  trigger: HTMLElement | null;
  seq: number;
}

const form = part<LeadFormProps>("lead_form", () => import("./lead-form"));

export const LeadContext = createContext<LeadApi | null>(null);

export interface LeadCaptureProps {
  config: LeadClientConfig;
  lang: "en" | "ar";
  /** The "model of interest" options: each model, then each of its trims. */
  interestOptions: { value: string; label: string }[];
  /** [trimId, modelId] for every trim on the page. */
  trimModel: [string, string][];
  /** Ids of the models not on sale yet: whatever CTA was pressed, a request for one is interest. */
  comingSoon: readonly string[];
  /** The page's model names by id: the modal's title when a model is prefilled. */
  modelNames: Record<string, string>;
  children: ReactNode;
}

export function LeadCapture({ children, ...props }: LeadCaptureProps) {
  const [call, setCall] = useState<LeadCall | null>(null);
  // Counted apart from the call, so a press after a closed notice is a new one.
  const presses = useRef(0);
  const api = useMemo<LeadApi>(
    () => ({
      open: (request, trigger) => setCall({ request, trigger, seq: ++presses.current }),
      preload: form.preload,
    }),
    [],
  );
  useEffect(() => whenIdle(form.preload), []);
  const { Component: LeadForm, failed, retry } = usePart(form, call?.seq ?? 0);
  return (
    <LeadContext.Provider value={api}>
      {children}
      {call && LeadForm ? <LeadForm {...props} call={call} /> : null}
      {failed ? (
        <PartFailed
          lang={props.lang}
          onRetry={retry}
          onClose={() => setCall(null)}
          whatsappHref={props.config.whatsappHref}
        />
      ) : null}
    </LeadContext.Provider>
  );
}

/** A lead CTA. Renders nothing unless lead capture is on for this page. */
export function LeadButton({
  request,
  label,
  variant = "primary",
  size = "md",
  className,
}: {
  request: LeadOpenRequest;
  label: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}) {
  const lead = useContext(LeadContext);
  if (!lead) return null;
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      data-lead-opener={request.type}
      onPointerEnter={lead.preload}
      onFocus={lead.preload}
      onClick={(e) => lead.open(request, e.currentTarget)}
    >
      {label}
    </Button>
  );
}
