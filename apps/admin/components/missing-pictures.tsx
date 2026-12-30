"use client";

import { useEffect } from "react";
import { makePictures, type PictureCar } from "../lib/car-pictures/queue";

/**
 * Draws nothing. Has the pictures these cars lack made in the background; each appears where CarPicture
 * draws its car. Only for somebody who may change the Catalogue: the server refuses anybody else.
 */
export function MissingPictures({ cars }: { cars: PictureCar[] }) {
  useEffect(() => makePictures(cars), [cars]);
  return null;
}
