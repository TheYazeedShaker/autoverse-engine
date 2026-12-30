// What the browser uses of Sentry, by name. client-sdks.ts fetches this file, not the package: fetching
// the package whole would bring its session replay and feedback form too.
export {
  captureException,
  captureMessage,
  captureRouterTransitionStart,
  init,
} from "@sentry/nextjs";
