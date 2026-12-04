import createMiddleware from "next-intl/middleware";
import { routing } from "./lib/i18n/routing";

export default createMiddleware(routing);

export const config = {
  // Skip API routes, Next internals, files with an extension (public assets) and the static
  // o2-voicebot and o2-guard pages (served from public/, no locale).
  matcher: ["/((?!api|_next|_vercel|o2-voicebot|o2-guard|.*\..*).*)"],
};
