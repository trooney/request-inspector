import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const AUTH_REALM = "Request Inspector";

function isBasicAuthEnabled() {
  return process.env.BASIC_AUTH_ENABLED?.trim() === "1";
}

function getBasicAuthCredentials(header: string | null) {
  if (!header?.startsWith("Basic ")) {
    return null;
  }

  try {
    const decoded = atob(header.slice("Basic ".length));
    const separatorIndex = decoded.indexOf(":");
    if (separatorIndex === -1) {
      return null;
    }

    return {
      user: decoded.slice(0, separatorIndex),
      password: decoded.slice(separatorIndex + 1),
    };
  } catch {
    return null;
  }
}

function unauthorized() {
  return new Response("Authentication required.", {
    status: 401,
    headers: {
      "WWW-Authenticate": `Basic realm="${AUTH_REALM}"`,
    },
  });
}

export function proxy(request: NextRequest) {
  if (!isBasicAuthEnabled()) {
    return NextResponse.next();
  }

  const expectedUser = process.env.BASIC_AUTH_USER?.trim();
  const expectedPassword = process.env.BASIC_AUTH_PASSWORD?.trim();

  if (!(expectedUser && expectedPassword)) {
    return new Response("Basic auth is enabled but not configured.", { status: 500 });
  }

  const credentials = getBasicAuthCredentials(request.headers.get("authorization"));
  if (credentials?.user === expectedUser && credentials.password === expectedPassword) {
    return NextResponse.next();
  }

  return unauthorized();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
