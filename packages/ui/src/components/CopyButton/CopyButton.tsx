"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "../Button";

// CopyButton — puts one text on the clipboard and says whether it did: "Copied", or the words for when
// the browser refused. The answer is on the button and in a live region, and goes back after a moment.

export interface CopyButtonProps {
  /** What is copied, exactly. */
  text: string;
  /** The button's words: "Copy link". */
  label: string;
  /** Its accessible name, when the words alone don't say what is copied. It starts with the label. */
  name?: string;
  copied?: string;
  failed?: string;
  className?: string;
}

const SAID_FOR_MS = 2500;

export function CopyButton({
  text,
  label,
  name,
  copied = "Copied",
  failed = "Couldn't copy",
  className,
}: CopyButtonProps) {
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    let answer = copied;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Refused, or no clipboard on this page: said on the button, so nobody pastes the wrong thing.
      answer = failed;
    }
    setSaid(answer);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), SAID_FOR_MS);
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        className={className ? `min-h-11 ${className}` : "min-h-11"}
        aria-label={said ? undefined : name}
        onClick={() => void copy()}
      >
        {said ?? label}
      </Button>
      <span role="status" className="sr-only">
        {said}
      </span>
    </>
  );
}
