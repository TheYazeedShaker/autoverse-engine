"use client";

import { Button } from "@autoverse/ui";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MAKE_RESULTS, type MakeResult } from "../lib/car-pictures/names";
import { picturesCopy as copy } from "../lib/car-pictures/copy";

// Makes the pictures it is given, one car after another, while the page stays open; "Stop" ends after the
// one being made. Nothing starts by itself, and closing the page stops it. The pictures already made stay.

export interface PictureCar {
  brandKey: string;
  modelKey: string;
}

/** One of the words the address answers with; anything else counts as failed. By hand, because Zod would put the page over its size limit. */
function resultOf(answer: unknown): MakeResult {
  const said = typeof answer === "object" && answer && "result" in answer ? answer.result : null;
  return MAKE_RESULTS.find((r) => r === said) ?? "failed";
}

async function make({ brandKey, modelKey }: PictureCar): Promise<MakeResult> {
  try {
    const response = await fetch("/catalogue/picture/make", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brand: brandKey, model: modelKey }),
      redirect: "error",
    });
    return resultOf(await response.json());
  } catch {
    return "failed";
  }
}

/** Once these come back, every other car would answer the same. */
const ENDS: ReadonlySet<MakeResult> = new Set(["busy", "not_connected"]);

export function MakePictures({ cars, again = false }: { cars: PictureCar[]; again?: boolean }) {
  const router = useRouter();
  const stop = useRef(false);
  const [at, setAt] = useState<number | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  if (cars.length === 0 && said === null) return null;

  const run = async () => {
    stop.current = false;
    setSaid(null);
    const tally: Record<MakeResult, number> = {
      made: 0,
      none: 0,
      busy: 0,
      not_connected: 0,
      failed: 0,
    };
    for (const [i, car] of cars.entries()) {
      if (stop.current) break;
      setAt(i + 1);
      const result = await make(car);
      tally[result] += 1;
      if (ENDS.has(result)) break;
    }
    setAt(null);
    setSaid(copy.done(tally));
    if (tally.made > 0) router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      {at !== null ? (
        <Button variant="secondary" className="min-h-11" onClick={() => (stop.current = true)}>
          {copy.stop}
        </Button>
      ) : cars.length > 0 ? (
        <Button variant="secondary" className="min-h-11" onClick={() => void run()}>
          {again ? copy.again(cars.length) : copy.make(cars.length)}
        </Button>
      ) : null}
      <p role="status" className="text-admin-ink-muted text-dense">
        {at !== null ? copy.making(at, cars.length) : said}
      </p>
    </div>
  );
}
