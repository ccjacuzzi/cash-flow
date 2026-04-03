import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  const cookieOptions = {
    // Keep sessions stable across iOS PWA launches.
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax" as const,
    secure:
      typeof window !== "undefined" ? window.location.protocol === "https:" : false,
    path: "/",
  };

  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions,
      cookies: {
        getAll() {
          if (typeof document === "undefined") return [];
          if (!document.cookie) return [];
          return document.cookie.split("; ").map((cookie) => {
            const [name, ...rest] = cookie.split("=");
            const rawValue = rest.join("=");
            const value = rawValue ? decodeURIComponent(rawValue) : rawValue;
            return { name, value };
          });
        },
        setAll(cookiesToSet) {
          if (typeof document === "undefined") return;
          cookiesToSet.forEach(({ name, value, options }) => {
            const opts = { ...cookieOptions, ...options };
            // Supabase cookie values can contain JSON and special characters.
            let cookie = `${name}=${encodeURIComponent(value)}`;
            if (opts.maxAge) cookie += `; Max-Age=${opts.maxAge}`;
            if (opts.path) cookie += `; Path=${opts.path}`;
            if (opts.sameSite) cookie += `; SameSite=${opts.sameSite}`;
            if (opts.secure) cookie += "; Secure";
            document.cookie = cookie;
          });
        },
      },
    },
  );
}
