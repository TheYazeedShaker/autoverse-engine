import { Button } from "@autoverse/ui";
import Form from "next/form";
import { FilterGo } from "../../../components/filter-go";
import { NativeSelect } from "../../leads/inbox/native-select";
import { type AnalyticsQuery } from "../query";
import { pagesCopy } from "./copy";
import { EVERY_MARKET, type Choice } from "./owners";

const copy = pagesCopy.filters;

/** The brochures' and the showroom's brand and market, in the page's address: a GET form, as the dates are. */
export function Filters({
  query,
  pages,
  brand,
  market,
  brands,
  markets,
}: {
  query: AnalyticsQuery;
  pages: string;
  brand: string | null;
  /** The one the figures follow, from the address or the top bar. */
  market: string | null;
  brands: readonly Choice[];
  markets: readonly Choice[];
}) {
  const period =
    query.key === "custom" ? { from: query.from, to: query.to } : { period: query.key };
  // A car has its brand already.
  const kept = { ...period, tab: "visits", pages, ...(query.car ? { car: query.car } : {}) };
  return (
    <Form action="/analytics" aria-label={copy.label} className="flex flex-wrap items-end gap-3">
      {Object.entries(kept).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {query.car ? null : (
        <NativeSelect
          showLabel
          label={copy.brand}
          name="brand"
          defaultValue={brand ?? ""}
          options={[{ value: "", label: copy.everyBrand }, ...brands]}
        />
      )}
      <NativeSelect
        showLabel
        label={copy.market}
        name="market"
        defaultValue={market ?? EVERY_MARKET}
        options={[{ value: EVERY_MARKET, label: copy.everyMarket }, ...markets]}
      />
      <FilterGo values={{ brand: brand ?? "", market: market ?? EVERY_MARKET }}>
        <Button type="submit" size="sm" variant="secondary" className="min-h-11">
          {copy.show}
        </Button>
      </FilterGo>
    </Form>
  );
}
