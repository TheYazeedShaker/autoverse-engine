import { routerTransitionStart, startAnalytics, startErrorReports } from "./lib/client-sdks";

// Client-side observability (browser). Next.js runs this on the client automatically, before the
// page hydrates, so it stays tiny: the SDKs themselves arrive once the page is idle
// (lib/client-sdks.ts), and until then the page keeps what goes wrong.
startErrorReports();
startAnalytics();

export const onRouterTransitionStart = routerTransitionStart;
