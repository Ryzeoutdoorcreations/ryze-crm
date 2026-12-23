import { NextResponse, type NextRequest } from "next/server";

// Cheap gate: no session cookie → login. Pages still verify the token and permissions server-side.
export function middleware(req: NextRequest) {
  if (!req.cookies.has("ryze_session")) {
    // Use the address the person typed (e.g. ryzeos.net). On Netlify req.url carries the netlify.app host, which sent
    // logged-out people to another domain where their login cookie doesn't exist.
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
    return NextResponse.redirect(new URL("/login", host ? `${proto}://${host}` : req.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!\\.netlify/|\\.well-known/oauth-|oauth/authorize|api/mcp|api/oauth/|login|privacy|support|book|meet/|a/|q/|c/|co/|i/|p/|pay/|po/|portal|api/public|bbq/|pavers/|walls/|_next|favicon.ico|icon.png|apple-icon.png|ryze-logo.png|icon-192.png|icon-512.png|icon-maskable.png|manifest.webmanifest|sw.js|offline.html|robots.txt).*)"] };
