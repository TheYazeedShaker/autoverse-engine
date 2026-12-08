import type { Metadata } from "next";
import { StatusScreen } from "../components/status-screen";
import { statusCopy } from "../lib/copy";

const copy = statusCopy.notFound;
export const metadata: Metadata = { title: copy.title };

export default function NotFound() {
  return <StatusScreen sentence={copy.sentence} actionLabel={copy.action} href={copy.href} />;
}
