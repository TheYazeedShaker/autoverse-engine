import type { ImageProps } from "next/image";
import { getImgProps } from "next/dist/shared/lib/get-img-props";
import defaultLoader from "next/dist/shared/lib/image-loader";
import { preload as preloadResource } from "react-dom";

// A picture, resized and served exactly as next/image does it, as a plain <img> made on the server.
// next/image's own component is a client one, and what it adds in the browser (load callbacks, the
// blur placeholder) this page doesn't use, so its code stays out of the page's first load (D31).
//
// This is next/image's public getImageProps, line for line, from the modules it is made of: the
// public entry point brings the client component into the page with it, even for this function
// alone. photo.test.tsx holds the two to the same answer, so a Next upgrade that moves them apart
// fails there.

export function Photo({ preload, ...image }: ImageProps) {
  const { props } = getImgProps(
    { ...image, ...(preload ? { loading: "eager" as const } : {}) },
    {
      defaultLoader,
      // The images settings of next.config.js: Next replaces this name when it builds.
      imgConf: process.env.__NEXT_IMAGE_OPTS as never,
    },
  );
  if (preload) {
    // React hoists the hint into <head>.
    preloadResource(props.src, {
      as: "image",
      imageSrcSet: props.srcSet,
      imageSizes: props.sizes,
      fetchPriority: image.fetchPriority,
    });
  }
  return <img {...props} />;
}
