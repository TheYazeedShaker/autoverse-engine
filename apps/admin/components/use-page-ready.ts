import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * False in the page as the server sends it, true once its script is running. A form that its script
 * sends keeps its button disabled until then: pressed earlier, the browser would send the form itself.
 * (A disabled button also stops Enter in a field.) Such a form is method="post" too, so that if
 * anything still sends it, a password manager for one, its fields never go in the address.
 */
export function usePageReady(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
