import { useId, type ReactNode } from "react";
import { cn } from "../../cn";

// SiteFooter — the foot of every consumer page (SPEC-component-footer), rebuilt from the approved page:
// a headline with the calls to action, the brand's words beside up to a few columns, and a last line
// with the social links.
//
// - A server component: links and slots only. The app passes its client buttons as `actions`.
// - Data only: whatever is missing is left out with its heading, never a placeholder. The app checks
//   every href before it gets here (apps/consumer/lib/showroom/footer.ts).
// - On the Onyx surface, like the TopBar: it re-publishes the contextual pair, so the inverting primary
//   button is Mist on dark and AA.
// - The compare tray floats over the bottom of the page. While it is there, the footer leaves it room,
//   so its last line is never covered.

export interface SiteFooterLink {
  label: string;
  href: string;
  /** Opens in a new tab, and says so to a screen reader. */
  external?: boolean;
  /** A phone number or an email reads left to right in Arabic too: the part after the label. */
  ltrValue?: string;
}

export interface SiteFooterColumn {
  id: string;
  title: string;
  links: SiteFooterLink[];
  /** A line of text before the links, e.g. the cities. */
  text?: string;
}

export interface SiteFooterProps {
  /** e.g. the brand and the country, above the headline. */
  eyebrow: string;
  headline?: string | null;
  /** The brand's logo for dark surfaces, or null to show its name. */
  logo?: ReactNode | null;
  brandName: string;
  description?: string | null;
  columns: SiteFooterColumn[];
  social: SiteFooterLink[];
  /** The social links' accessible name, e.g. "Social media". */
  socialLabel: string;
  /** Said after a link that opens in a new tab. */
  newTabLabel: string;
  /** e.g. "Powered by …". */
  credit: string;
  /** The page's calls to action: buttons or links. */
  actions?: ReactNode;
  className?: string;
}

const LINK =
  "text-on-onyx-soft hover:text-on-onyx focus-visible:ring-fg rounded-sm transition-colors duration-(--av-dur-modal) ease-(--av-ease-modal) focus-visible:outline-none focus-visible:ring-2 motion-reduce:transition-none";

function FooterLink({
  link,
  newTabLabel,
  className,
}: {
  link: SiteFooterLink;
  newTabLabel: string;
  className?: string;
}) {
  return (
    <a
      href={link.href}
      className={cn(LINK, className)}
      {...(link.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {link.label}
      {link.ltrValue ? (
        <>
          {" "}
          <bdi dir="ltr">{link.ltrValue}</bdi>
        </>
      ) : null}
      {link.external ? (
        <>
          {" "}
          <span className="sr-only">({newTabLabel})</span>
        </>
      ) : null}
    </a>
  );
}

export function SiteFooter({
  eyebrow,
  headline,
  logo,
  brandName,
  description,
  columns,
  social,
  socialLabel,
  newTabLabel,
  credit,
  actions,
  className,
}: SiteFooterProps) {
  const id = useId();
  const shown = columns.filter((c) => c.links.length > 0 || c.text);
  return (
    <footer
      className={cn(
        "bg-surface-onyx text-on-onyx px-4 pt-14 pb-9 sm:px-[6.5vw] lg:pt-20 [--av-bg:var(--av-surface-onyx)] [--av-fg-muted:var(--av-on-onyx-muted)] [--av-fg:var(--av-on-onyx)] [body:has([data-compare-tray])_&]:pb-56 sm:[body:has([data-compare-tray])_&]:pb-36",
        className,
      )}
    >
      <div className="mx-auto max-w-[110rem]">
        <div className="border-on-onyx/10 flex flex-wrap items-end justify-between gap-6 border-b pb-9 lg:pb-14">
          <div className="min-w-0">
            <p className="text-on-onyx-muted text-xs tracking-[0.2em] uppercase rtl:tracking-normal">
              {eyebrow}
            </p>
            {headline ? (
              <h2 className="mt-3 max-w-[18ch] text-3xl leading-tight font-light tracking-tight text-balance break-words lg:text-4xl rtl:tracking-normal">
                {headline}
              </h2>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-9 py-9 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-[1.4fr] lg:gap-x-12 lg:py-14">
          <div className="col-span-2 min-w-0 lg:col-span-1">
            {logo ?? (
              <p className="text-lg font-semibold tracking-tight rtl:tracking-normal">
                {brandName}
              </p>
            )}
            {description ? (
              <p className="text-on-onyx-muted mt-4 max-w-[38ch] text-sm leading-relaxed break-words">
                {description}
              </p>
            ) : null}
          </div>
          {shown.map((column) => (
            <div key={column.id} className="min-w-0">
              <h3
                id={`${id}-${column.id}`}
                className="text-on-onyx-muted text-xs font-semibold tracking-[0.18em] uppercase rtl:tracking-normal"
              >
                {column.title}
              </h3>
              {column.text ? (
                <p className="text-on-onyx-soft mt-4 text-sm leading-relaxed break-words">
                  {column.text}
                </p>
              ) : null}
              {column.links.length > 0 ? (
                <ul
                  role="list"
                  aria-labelledby={`${id}-${column.id}`}
                  className="mt-3 flex flex-col"
                >
                  {column.links.map((link) => (
                    <li key={`${link.label} ${link.href}`}>
                      <FooterLink
                        link={link}
                        newTabLabel={newTabLabel}
                        className="inline-block max-w-full py-1 text-sm break-words"
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </div>

        <div className="border-on-onyx/10 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
          <p className="text-on-onyx-muted text-xs">{credit}</p>
          {social.length > 0 ? (
            <ul role="list" aria-label={socialLabel} className="flex flex-wrap gap-2.5">
              {social.map((link) => (
                <li key={`${link.label} ${link.href}`}>
                  <FooterLink
                    link={link}
                    newTabLabel={newTabLabel}
                    className="border-on-onyx/20 hover:border-on-onyx/50 flex min-h-10 items-center rounded-full border px-4 text-xs font-semibold"
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
