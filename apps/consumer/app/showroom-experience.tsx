"use client";

import { ModelCarousel, CompareTray, useReducedMotion, type HeroModel } from "@autoverse/ui";
import {
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { COPY, type Lang } from "../lib/showroom/copy";
import type { DrawerContent } from "../lib/showroom/drawer";
import { createSpyHold, currentSection } from "../lib/showroom/spy";
import { RangeExplorer, type RangeExplorerProps } from "./range-explorer";
import { SpecDrawerContext } from "./spec-drawer-trigger";
import { CompareContext, type CompareApi } from "./compare-controls";
import { COMPARE_LIMIT, COMPARE_MIN, compareHref, toggleCompare } from "../lib/showroom/compare";
import { LeadContext } from "./lead-capture";
import { whenIdle } from "../lib/client-sdks";
import { part, PartFailed, usePart } from "./on-demand";

// The drawer is fetched when it is first opened, and ahead of that once the page is idle, so the
// press finds it there. A press before it has arrived opens it as soon as it does.
const specDrawer = part("spec_drawer", () => import("./spec-drawer.lazy"));
// The dock is hidden until the hero has scrolled away, so it isn't rendered on the server or in the
// first load: it is fetched once the page is idle, or at the first scroll, whichever comes first. If it
// can't be, it stays away: nobody pressed anything, and the sections are all on the page.
const modelDock = part("model_dock", () => import("./model-dock.lazy"));

// The showroom's interactive shell (spec §4, §5.3–5.5): the hero carousel, the model dock and the
// range, sharing ONE active model.
//
// - Two-way sync: the carousel, the dock and scroll-spy all set the active model; the carousel follows
//   the dock and the spy, and the dock follows the carousel and the spy.
// - The dock shows only the models the filters leave visible, in their order, and hides below 2
//   (spec §5.4, §10). It appears once the hero is scrolled past, as in the approved page.
// - A dock pick (or Show trims) scrolls to the model's section. Scroll-spy is suspended until
//   `scrollend` (with a timeout for browsers without it), so the dock doesn't flicker on the way.
//
// Everything visual stays server-rendered: the hero images and the sections are nodes from the page.

export interface DockEntry {
  id: string;
  name: string;
  slug: string;
}

export interface ShowroomExperienceProps {
  lang: Lang;
  numberingSystem: string;
  locale: string;
  hero: HeroModel[];
  dock: DockEntry[];
  /** Ids of the models not on sale yet: they say so in the hero, and their lead action there and in
   *  the drawer is "Register your interest". */
  comingSoon: readonly string[];
  backdrop?: ReactNode;
  range: Omit<RangeExplorerProps, "onVisibleChange" | "lang" | "locale" | "numberingSystem">;
  /** Per trim id: its drawer content (resolved on the server) and its side-view image element. */
  drawers: Record<string, { content: DrawerContent; image: ReactNode | null }>;
  /** Per trim id: its name and tray thumbnail, for the compare tray. */
  compare: Record<string, { name: string; thumbnail: ReactNode | null }>;
  /** The compare page, or null while its flag is off (Compare stays disabled). */
  compareBase: string | null;
}

export function ShowroomExperience({
  lang,
  numberingSystem,
  locale,
  hero,
  dock,
  comingSoon,
  backdrop,
  range,
  drawers,
  compare,
  compareBase,
}: ShowroomExperienceProps) {
  const t = COPY[lang];
  // Lead capture (slice 7): present only when the page allowed it (LeadCapture). The hero's ghost
  // "Book a test drive" prefills the active model; the drawer's prefills its model and trim.
  const lead = useContext(LeadContext);
  const heroModels = useMemo(
    () =>
      hero.map((m) =>
        comingSoon.includes(m.id)
          ? { ...m, note: t.comingSoon, bookTestDriveLabel: t.registerInterest }
          : m,
      ),
    [hero, comingSoon, t],
  );
  const trimToModel = useMemo(
    () => new Map(hero.flatMap((m) => m.trims.map((tr) => [tr.id, m.id] as const))),
    [hero],
  );
  // The spec drawer (slice 5): one at a time, for the trim whose "Technical data" was pressed. The
  // last trim stays mounted while closed, so nothing jumps as it closes.
  // The drawer's own state lives in SpecDrawerHost, so opening and closing it re-render only the
  // drawer, not this whole shell: that render was what delayed the exit (slice 8 review).
  const drawerHost = useRef<DrawerHostApi | null>(null);
  const drawerApi = useMemo(
    () => ({
      open: (trimId: string, trigger: HTMLElement | null) =>
        drawerHost.current?.open(trimId, trigger),
    }),
    [],
  );
  // Compare (slice 6): the trims picked for comparison, in pick order, shared by the cards' checkboxes
  // and the tray. In memory for the visit.
  const [compareSelected, setCompareSelected] = useState<string[]>([]);
  const compareApi = useMemo<CompareApi>(
    () => ({
      selected: compareSelected,
      atLimit: compareSelected.length >= COMPARE_LIMIT,
      toggle: (trimId, on) => setCompareSelected((s) => toggleCompare(s, trimId, on)),
    }),
    [compareSelected],
  );
  const reduced = useReducedMotion();
  const [activeId, setActiveId] = useState(hero[0]?.id ?? "");
  const [visibleIds, setVisibleIds] = useState<string[]>(() => dock.map((d) => d.id));
  const [heroPast, setHeroPast] = useState(false);
  const [dockWanted, setDockWanted] = useState(false);
  const { Component: ModelDock } = usePart(modelDock, dockWanted ? 1 : 0);
  useEffect(() => {
    const want = () => setDockWanted(true);
    const off = whenIdle(want);
    window.addEventListener("scroll", want, { once: true, passive: true });
    return () => {
      off();
      window.removeEventListener("scroll", want);
    };
  }, []);
  const heroRef = useRef<HTMLDivElement>(null);
  const spyHold = useRef<ReturnType<typeof createSpyHold> | null>(null);

  const numbers = useMemo(() => {
    const cache = new Map<number, Intl.NumberFormat>();
    return (n: number, fractionDigits: number) => {
      let f = cache.get(fractionDigits);
      if (!f) {
        f = new Intl.NumberFormat(lang === "ar" ? locale : "en", {
          numberingSystem,
          minimumFractionDigits: fractionDigits,
          maximumFractionDigits: fractionDigits,
        });
        cache.set(fractionDigits, f);
      }
      return f.format(n);
    };
  }, [lang, locale, numberingSystem]);

  // Past the hero: the dock appears.
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry) setHeroPast(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Scroll-spy over the visible sections.
  useEffect(() => {
    let frame = 0;
    const spy = () => {
      frame = 0;
      if (spyHold.current?.isHeld()) return;
      const boxes = [...document.querySelectorAll<HTMLElement>("[data-range-model]")].map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.dataset.rangeModel!, start: r.top, end: r.bottom };
      });
      const doc = document.documentElement;
      const atBottom = window.scrollY + window.innerHeight >= doc.scrollHeight - 2;
      const id = currentSection(boxes, window.innerHeight, atBottom);
      if (id) setActiveId((prev) => (prev === id ? prev : id));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(spy);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      spyHold.current?.release();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const scrollToModel = useCallback(
    (id: string) => {
      const el = [...document.querySelectorAll<HTMLElement>("[data-range-model]")].find(
        (s) => s.dataset.rangeModel === id,
      );
      if (!el) return;
      spyHold.current ??= createSpyHold(window);
      spyHold.current.hold();
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    },
    [reduced],
  );

  const pick = (id: string) => {
    setActiveId(id);
    scrollToModel(id);
  };

  const dockModels = visibleIds
    .map((id) => dock.find((d) => d.id === id))
    .filter((d): d is DockEntry => d !== undefined)
    .map((d) => ({ id: d.id, name: d.name, href: `#${d.slug}` }));

  return (
    <>
      <div ref={heroRef}>
        <ModelCarousel
          models={heroModels}
          activeId={activeId}
          onActiveChange={setActiveId}
          onShowTrims={pick}
          dir={lang === "ar" ? "rtl" : "ltr"}
          formatNumber={numbers}
          backdrop={backdrop}
          bookTestDrive={
            lead
              ? {
                  label: t.bookTestDrive,
                  onClick: (modelId, trigger) =>
                    lead.open(
                      { type: comingSoon.includes(modelId) ? "interest" : "test_drive", modelId },
                      trigger,
                    ),
                }
              : undefined
          }
          className="h-[max(calc(100svh-var(--av-topbar-height)),40rem)]"
          labels={{
            region: t.modelsLabel,
            previous: t.previousModel,
            next: t.nextModel,
            trim: t.trim,
            power: t.power,
            topSpeed: t.topSpeed,
            accel: t.accel,
            unitHp: t.unitHp,
            unitKph: t.unitKph,
            unitSeconds: t.unitSeconds,
            configure: t.configure,
            showTrims: t.showTrims,
            imagePlaceholder: t.imageComingSoon,
            announce: (name, position, total) =>
              t.announceModel(name, numbers(position, 0), numbers(total, 0)),
          }}
        />
      </div>
      {ModelDock && dockModels.length >= 2 ? (
        <ModelDock
          models={dockModels}
          activeId={activeId}
          onPick={pick}
          label={t.modelsLabel}
          shown={heroPast}
          // Its margin stops the dock before the end of the range, so it never floats over the
          // footer. The section takes the same space back: nothing moves.
          className="peer mb-20"
        />
      ) : null}
      <section
        aria-labelledby="range-title"
        className="bg-surface-panel px-4 pt-20 pb-36 peer-data-[shown]:-mt-20 sm:px-[6.5vw] lg:pt-16"
      >
        <div className="mx-auto max-w-[120rem]">
          <CompareContext.Provider value={compareApi}>
            <SpecDrawerContext.Provider value={drawerApi}>
              <RangeExplorer
                {...range}
                lang={lang}
                locale={locale}
                numberingSystem={numberingSystem}
                onVisibleChange={setVisibleIds}
              />
            </SpecDrawerContext.Provider>
          </CompareContext.Provider>
        </div>
      </section>
      <CompareTray
        items={compareSelected
          .map((id) => ({ id, item: compare[id] }))
          .filter(
            (x): x is { id: string; item: NonNullable<typeof x.item> } => x.item !== undefined,
          )
          .map(({ id, item }) => ({ id, name: item.name, thumbnail: item.thumbnail }))}
        onRemove={(id) => setCompareSelected((s) => toggleCompare(s, id, false))}
        href={compareHref(compareBase, compareSelected, lang)}
        minToCompare={COMPARE_MIN}
        labels={{
          region: t.compareRegion,
          remove: t.removeItem,
          removeShort: t.remove,
          compare: (n) => t.compareN(numbers(n, 0)),
          status: (n) => t.compareStatus(numbers(n, 0), n),
        }}
      />
      <SpecDrawerHost
        apiRef={drawerHost}
        drawers={drawers}
        lang={lang}
        trimToModel={trimToModel}
        comingSoon={comingSoon}
      />
    </>
  );
}

interface DrawerHostApi {
  open: (trimId: string, trigger: HTMLElement | null) => void;
}

/** The spec drawer and its state (slice 5; isolated in slice 8 so it re-renders alone). */
function SpecDrawerHost({
  apiRef,
  drawers,
  lang,
  trimToModel,
  comingSoon,
}: {
  apiRef: RefObject<DrawerHostApi | null>;
  drawers: ShowroomExperienceProps["drawers"];
  lang: Lang;
  trimToModel: ReadonlyMap<string, string>;
  comingSoon: readonly string[];
}) {
  const t = COPY[lang];
  const lead = useContext(LeadContext);
  // One at a time, for the trim whose "Technical data" was pressed. The last trim stays mounted
  // while closed, so nothing jumps as it closes.
  const [drawerTrim, setDrawerTrim] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTrigger, setDrawerTrigger] = useState<HTMLElement | null>(null);
  useImperativeHandle(
    apiRef,
    () => ({
      open: (trimId, trigger) => {
        setDrawerTrigger(trigger);
        setDrawerTrim(trimId);
        setDrawerOpen(true);
        setPresses((n) => n + 1);
      },
    }),
    [],
  );
  useEffect(() => whenIdle(specDrawer.preload), []);
  const [presses, setPresses] = useState(0);
  const { Component: SpecDrawer, failed, retry } = usePart(specDrawer, presses);
  const drawer = drawerTrim ? drawers[drawerTrim] : undefined;
  if (!drawer) return null;
  if (failed) {
    return (
      <PartFailed
        lang={lang}
        onRetry={retry}
        onClose={() => {
          setDrawerOpen(false);
          setPresses(0);
        }}
      />
    );
  }
  if (!SpecDrawer) return null;
  const modelId = drawerTrim ? (trimToModel.get(drawerTrim) ?? null) : null;
  const soon = modelId !== null && comingSoon.includes(modelId);
  return (
    <SpecDrawer
      open={drawerOpen}
      onOpenChange={setDrawerOpen}
      title={t.modelDetails}
      {...drawer.content}
      image={drawer.image}
      imagePlaceholderLabel={t.imageComingSoon}
      labels={{ close: t.close, configure: t.configure }}
      // Nothing to configure before it is on sale: interest is its one action.
      noConfigure={soon}
      secondaryAction={
        lead && drawerTrim
          ? {
              label: soon ? t.registerInterest : t.bookTestDrive,
              onClick: (trigger) =>
                lead.open(
                  { type: soon ? "interest" : "test_drive", modelId, trimId: drawerTrim },
                  trigger,
                ),
            }
          : undefined
      }
      returnFocusTo={drawerTrigger}
      dir={lang === "ar" ? "rtl" : "ltr"}
    />
  );
}
