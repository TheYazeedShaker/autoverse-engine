import { getImageProps } from "next/image";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Photo } from "./photo";

// Photo must be next/image's public getImageProps, whatever Next does inside.
const picture = {
  src: "/demo/car.png",
  alt: "Demo SUV, side view",
  sizes: "50vw",
  fill: true,
  className: "object-contain",
} as const;

describe("Photo", () => {
  it.each([{}, { loading: "lazy" as const }, { fetchPriority: "high" as const }])(
    "gives the same <img> as next/image's getImageProps (%j)",
    (more) => {
      const same = renderToStaticMarkup(<img {...getImageProps({ ...picture, ...more }).props} />);
      expect(renderToStaticMarkup(<Photo {...picture} {...more} />)).toBe(same);
      expect(same).toContain("srcSet=");
    },
  );

  it("a preloaded picture is eager, and asks for the size its <img> will", () => {
    const html = renderToStaticMarkup(<Photo {...picture} preload fetchPriority="high" />);
    expect(html).toContain('<link rel="preload" as="image"');
    const srcSets = [...html.matchAll(/srcset="([^"]+)"/gi)].map((m) => m[1]);
    expect(srcSets).toHaveLength(2);
    expect(srcSets[0]).toBe(srcSets[1]);
    expect(html).not.toContain('loading="lazy"');
  });
});
