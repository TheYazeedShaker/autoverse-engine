"use client";

import { CarImageFrame } from "@autoverse/ui";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { madeOf, onMade, type PictureCar } from "../lib/car-pictures/queue";

/**
 * The picture's own shape, 16:9, at every width, so the whole car always shows: give it a width and never a
 * height. The drawn car has the same frame.
 */
export function PictureFrame({
  shows,
  className = "",
  children,
}: {
  shows?: "picture" | "drawn";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-picture-frame=""
      data-car-picture={shows}
      className={`bg-admin-well relative flex aspect-video w-full shrink-0 items-center justify-center overflow-hidden ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * A car's small picture, filling its frame edge to edge: the picture has the configurator's own scene
 * behind the car. Without one, or when it can't be loaded, the drawn car, in the same frame; one made
 * while the page is open takes its place.
 */
export function CarPicture({
  src: loaded,
  cars,
  label,
  className = "",
}: {
  /** pictureUrl()'s answer. */
  src: string | null;
  /** The car in each of its markets, the main one first. */
  cars: readonly PictureCar[];
  /** What it shows, for somebody who can't see it. */
  label: string;
  className?: string;
}) {
  const made = useSyncExternalStore(
    onMade,
    () => madeOf(cars),
    () => null,
  );
  const src = loaded ?? made;
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <PictureFrame shows={src && failed !== src ? "picture" : "drawn"} className={className}>
      {src && failed !== src ? (
        // A plain <img>: the address answers only this person, so Next's image service can't fetch it.
        <img
          src={src}
          alt={label}
          width={640}
          height={360}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(src)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <CarImageFrame view="side" image={null} placeholder="shape" placeholderLabel={label} />
      )}
    </PictureFrame>
  );
}
