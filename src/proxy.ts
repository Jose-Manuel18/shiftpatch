import { type NextRequest, NextResponse } from "next/server";
import { API_POLICY, isApiPath, makeNonce, pagePolicy } from "@/lib/csp";

// Sets the Content-Security-Policy on every answer except the build's static files (task I5). For a page it makes a fresh nonce, puts the
// policy on the request too (Next reads the nonce from it and puts it on its own inline scripts) and on the answer.
export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (isApiPath(pathname)) {
    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", API_POLICY);
    return response;
  }

  const policy = pagePolicy(makeNonce(), process.env.NODE_ENV === "development");
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // Static files are not documents, so a policy on them does nothing.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
