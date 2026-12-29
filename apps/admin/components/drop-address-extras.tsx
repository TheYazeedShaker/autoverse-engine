"use client";

import { useEffect } from "react";

// Drops everything after the path from the address and from this history entry, without reading it.
// Twice, on purpose: the inline script as the page is parsed, so it is gone at once; and after
// hydration, because Next may already have kept the whole address and would write it back. Nothing here
// touches location.hash, location.search or location.href.
const DROP = 'history.replaceState(null,"",location.pathname)';

export function DropAddressExtras({ nonce }: { nonce: string | undefined }) {
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  // The browser hides a nonce from the page once it has used it, so hydration sees it as different.
  return (
    <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: DROP }} />
  );
}
