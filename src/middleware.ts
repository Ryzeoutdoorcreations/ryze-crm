import { NextResponse, type NextRequest } from "next/server";

// Cheap gate: no session cookie → login. Pages still verify the token and permissions server-side.
export function middleware(req: NextRequest) {
  if (!req.cookies.has("ryze_session")) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/((?!login|q/|c/|i/|po/|api/public|_next|favicon.ico|icon.png|apple-icon.png|ryze-logo.png|icon-192.png|icon-512.png|icon-maskable.png|manifest.webmanifest|sw.js|robots.txt).*)"] };
