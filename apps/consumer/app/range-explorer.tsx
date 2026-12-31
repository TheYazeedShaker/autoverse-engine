"use client";

import {
  cn,
  CompactViewToggle,
  FILTER_SHEET_TRIGGER_CLASS,
  FilterSidebar,
  type FilterGroup,
  type FilterPanelProps,
} from "@autoverse/ui";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { COPY, type Lang } from "../lib/showroom/copy";
import { CompactContext, useCompactView } from "./compact-view";
import { part, PartFailed, usePart } from "./on-demand";
import type { FacetOption } from "../lib/showroom/loader";
import {
  activeCount,
  isFacetKey,
  isSortKey,
  NO_SELECTION,
  SORT_KEYS,
  toggle,
  visibleModelIds,
  type FacetKey,
  type ModelFacts,
  type Selection,
  type SortKey,
} from "../lib/showroom/range";

// The range with its filters (spec §5.5): the sticky sidebar from `lg`, a "Filters" pill that opens
// the bottom sheet below it, the result count, and the model sections, hidden and ordered per the
// current filters, search and sort.
//
// The sections are rendered on the SERVER (cards, images, prices) and passed in as nodes, so the
// catalogue never travels as client data beyond the small ModelFacts used to filter and sort. The
// initial render (no filters, featured order) is exactly the server's.
//
// Slice 4's dock will read the same visible list; slice 9 adds filter/sort events.

// The phones' filter sheet is fetched when a visitor first reaches for its pill. Until it is here
// the page shows the same pill, and a press before then opens the sheet as soon as it arrives.
const filterSheet = part("filter_sheet", () => import("./filter-sheet.lazy"));

export interface RangeSection {
  facts: ModelFacts;
  node: ReactNode;
}

export interface RangeExplorerProps {
  lang: Lang;
  /** The market's locale, for numbers and name order in Arabic. */
  locale: string;
  /**
   * The digits to use ("arab", "latn", …), resolved ONCE on the server and passed in, so the server
   * and the browser format numbers identically whatever their ICU defaults (no hydration mismatch).
   */
  numberingSystem: string;
  sections: RangeSection[];
  facets: { key: FacetKey; options: FacetOption[] }[];
  /** The eyebrow and title block, rendered by the page. */
  header: ReactNode;
  /** The compact view: the pill beside the count, and a chevron on each card. */
  compactView?: boolean;
  /** The visible model ids, in display order, whenever they change (the dock shows only these). */
  onVisibleChange?: (ids: string[]) => void;
}

const DEFAULT_OPEN: Record<FacetKey, boolean> = {
  body: true,
  fuel: true,
  drive: true,
  seats: false,
};

export function RangeExplorer({
  lang,
  locale,
  numberingSystem,
  sections,
  facets,
  header,
  compactView = false,
  onVisibleChange,
}: RangeExplorerProps) {
  const t = COPY[lang];
  const int = useMemo(
    () => new Intl.NumberFormat(lang === "ar" ? locale : "en", { numberingSystem }),
    [lang, locale, numberingSystem],
  );
  const view = useCompactView();
  const resultRef = useRef<HTMLParagraphElement>(null);
  const [selection, setSelection] = useState<Selection>(NO_SELECTION);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("featured");
  // The sheet: how often its pill was pressed before it was here, and whether it is open.
  const [sheetPresses, setSheetPresses] = useState(0);
  const {
    Component: FilterSheet,
    failed: sheetFailed,
    retry: retrySheet,
  } = usePart(filterSheet, sheetPresses);
  const [sheetOpen, setSheetOpen] = useState(false);

  const visible = useMemo(
    () =>
      visibleModelIds(
        sections.map((s) => s.facts),
        selection,
        search,
        sort,
        lang,
        locale,
      ),
    [sections, selection, search, sort, lang, locale],
  );
  const byId = useMemo(() => new Map(sections.map((s) => [s.facts.id, s.node])), [sections]);
  const onVisibleChangeRef = useRef(onVisibleChange);
  onVisibleChangeRef.current = onVisibleChange;
  useEffect(() => {
    onVisibleChangeRef.current?.(visible);
  }, [visible]);

  const groups: FilterGroup[] = facets.map(({ key, options }) => ({
    key,
    label: t.facet[key],
    defaultOpen: DEFAULT_OPEN[key],
    options: options.map((o) => ({
      value: o.value,
      // Seat counts are numbers: shown in the page's digits.
      label: key === "seats" ? int.format(Number(o.value)) : o.label[lang],
      count: int.format(o.count),
      countLabel: t.models(int.format(o.count), o.count),
    })),
  }));

  const clear = () => {
    setSelection(NO_SELECTION);
    setSearch("");
  };

  const shared: Omit<FilterPanelProps, "sortOptions" | "variant"> = {
    labels: {
      title: t.filters,
      clearAll: t.clearAll,
      search: t.searchModels,
      sortBy: t.sortBy,
      selectedCount: (n) => t.selectedCount(int.format(n)),
    },
    search,
    onSearchChange: setSearch,
    sort,
    onSortChange: (v) => {
      if (isSortKey(v)) setSort(v);
    },
    groups,
    selected: selection,
    onToggle: (key, value) => {
      if (isFacetKey(key)) setSelection((s) => toggle(s, key, value));
    },
    onClear: clear,
  };

  const active = activeCount(selection);
  const shown = int.format(visible.length);
  const resultText = t.resultCount(shown, int.format(sections.length), sections.length);
  const sheetLabel = active ? t.filtersActive(int.format(active)) : t.filters;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        {header}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
          <p
            ref={resultRef}
            tabIndex={-1}
            className="text-on-panel-muted text-xs focus:outline-none"
            aria-live="polite"
            data-result-count
          >
            {resultText}
          </p>
          {compactView ? (
            <CompactViewToggle
              label={t.compactView}
              pressed={view.compact}
              onPressedChange={view.setCompact}
            />
          ) : null}
          {FilterSheet ? (
            <FilterSheet
              {...shared}
              open={sheetOpen}
              onOpenChange={setSheetOpen}
              sortOptions={SORT_KEYS.map((k) => ({ value: k, label: t.sortShort[k] }))}
              triggerLabel={sheetLabel}
              doneLabel={t.showResults(shown, visible.length)}
              status={resultText}
              triggerClassName="lg:hidden"
            />
          ) : (
            // The pill as the sheet's own trigger draws it, until the sheet is here.
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={false}
              className={cn(FILTER_SHEET_TRIGGER_CLASS, "lg:hidden")}
              onPointerEnter={filterSheet.preload}
              onFocus={filterSheet.preload}
              onClick={() => {
                setSheetPresses((n) => n + 1);
                setSheetOpen(true);
              }}
            >
              {sheetLabel}
            </button>
          )}
          {sheetFailed ? (
            <PartFailed
              lang={lang}
              onRetry={retrySheet}
              onClose={() => {
                setSheetPresses(0);
                setSheetOpen(false);
              }}
            />
          ) : null}
        </div>
      </div>
      <div className="mt-10 flex items-start gap-6 xl:gap-11">
        {/* Always rendered: search and sort still work when the data yields no facet groups. */}
        <FilterSidebar
          {...shared}
          sortOptions={SORT_KEYS.map((k) => ({ value: k, label: t.sort[k] }))}
          className="hidden lg:block"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-12 lg:gap-16">
          {visible.length === 0 ? (
            <div className="border-fg/15 flex flex-col items-start gap-3 rounded-xl border border-dashed p-8">
              <p className="text-on-panel text-base">{t.noMatch}</p>
              <button
                type="button"
                // This button unmounts as the sections return, so focus moves to the result count.
                onClick={() => {
                  clear();
                  resultRef.current?.focus();
                }}
                className="text-on-panel-muted hover:text-on-panel focus-visible:ring-focus-ring rounded-sm text-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2"
              >
                {t.clearAll}
              </button>
            </div>
          ) : (
            <CompactContext.Provider value={compactView ? view : null}>
              {visible.map((id) => (
                // scroll-mt: a dock pick scrolls here, and the section must clear the floating dock.
                <div key={id} data-range-model={id} className="scroll-mt-24">
                  {byId.get(id)}
                </div>
              ))}
            </CompactContext.Provider>
          )}
        </div>
      </div>
    </>
  );
}
