"use client";

import { useEffect, useState } from "react";
import type { LaterPictures, Pictures } from "./pictures";

/** The promise is null when this person isn't shown protection. */
export type PicturesPromise = Promise<Pictures> | null;

export function useLater(promise: PicturesPromise): LaterPictures {
  const [pictures, setPictures] = useState<LaterPictures>(null);
  useEffect(() => {
    let here = true;
    promise?.then(
      (answer) => here && setPictures(answer),
      () => here && setPictures({ kind: "failed" }),
    );
    return () => {
      here = false;
    };
  }, [promise]);
  return pictures;
}
