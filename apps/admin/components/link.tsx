"use client";

import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { useGoing } from "./shell/going";

/**
 * Next's link, which shows that it was pressed: at once on the link itself (globals.css, a[data-going]'s
 * mark), and in the shell. Every link inside the admin is this one (link.test.ts). Never prefetched: each
 * page is guarded and read for the person who opens it, when they do.
 */
export default function Link({
  children,
  href,
  ...props
}: ComponentProps<typeof NextLink> & { href: string }) {
  return (
    <NextLink href={href} prefetch={false} {...props}>
      {children}
      <Pressed href={href} />
    </NextLink>
  );
}

function Pressed({ href }: { href: string }) {
  const { pending } = useLinkStatus();
  useGoing(pending, href);
  return pending ? <span hidden data-going="" /> : null;
}
