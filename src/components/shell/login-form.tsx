"use client";

// The sign-in form at `/` (DESIGN.md "Sign in"). Always shown, even to someone who is signed in (AGENTS.md rule 32):
// submitting it replaces the session. The cookie sign-in is opt-in, so the request says `X-Auth-Mode: cookie`.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/client/api";
import { homeFor, parseUser } from "@/lib/client/session";
import { Banner, useAction } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { EyeIcon, EyeOffIcon } from "@/components/ui/icons";
import { Wordmark } from "@/components/ui/wordmark";
import { useSession } from "./session";

export function LoginForm() {
  const router = useRouter();
  const session = useSession();
  const { run, busy, active } = useAction();
  const password = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active()) return;
    const form = new FormData(event.currentTarget);
    const user = await run(async () => {
      const { data } = await api.post<{ user?: unknown }>(
        "/api/auth/login",
        { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") },
        // A 401 here is "wrong email or password", not a lost session. The server's own words go in the banner.
        { headers: { "X-Auth-Mode": "cookie" }, on401: "ignore", networkMessage: "Could not reach the server. Try again." },
      );
      const signedIn = parseUser(data?.user);
      if (!signedIn) throw new ApiError(200, "The server's answer could not be read.");
      return signedIn;
    });
    if (user === undefined) {
      // Refused: the email stays, the password clears, focus goes to the password.
      setShowPassword(false);
      if (password.current) {
        password.current.value = "";
        password.current.focus();
      }
      return;
    }
    session.signedIn(user);
    // No banner: the page is the confirmation, and a leftover line must never be read as the result of a claim.
    router.push(homeFor(user.role));
  }

  return (
    <div className="login-shell">
      <main className="login" id="content">
        <div className="login-card">
          <div className="login-brand">
            <Wordmark />
            <p className="lede">Agencies post nursing shifts. Nurses claim them.</p>
          </div>

          {session.user && (
            <p className="already" role="status">
              Signed in as <strong>{session.user.name}</strong>. <Link href={homeFor(session.user.role)}>Go to your page.</Link>
            </p>
          )}

          <form onSubmit={submit} method="post" aria-labelledby="sign-in">
            <h1 id="sign-in" className="sr-only">
              Sign in
            </h1>
            <Banner />
            <Field
              label="Email"
              type="email"
              name="email"
              autoComplete="username"
              placeholder="name@example.com"
              spellCheck={false}
              required
              data-testid="login-email-input"
            />
            <Field
              label="Password"
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              required
              ref={password}
              data-testid="login-password-input"
              endAdornment={
                <button
                  type="button"
                  className="input-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              }
            />
            <Button variant="primary" type="submit" busy={busy} data-testid="login-submit-button">
              Sign in
            </Button>
          </form>

          <p className="foot">Nurses, agencies and the admin all sign in here. Times are 24-hour, local to the facility.</p>
        </div>
      </main>
      <footer className="login-footer">
        <p className="foot-link">
          <Link href="/privacy">Privacy</Link>
        </p>
      </footer>
    </div>
  );
}
