"use client";

// F20: one more filter of a list that lives in the address beside the list's own keys (`open.role`), so Back, refresh and "open
// in a new tab" keep it. Changing it sends the list back to its first page. An empty value is left out of the address.

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function useUrlKey(prefix: string, name: string): { value: string; go: (next: string, options?: { replace?: boolean }) => void } {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const key = `${prefix}.${name}`;
  const value = (params.get(key) ?? "").trim().slice(0, 100);
  const go = (next: string, options?: { replace?: boolean }) => {
    const out = new URLSearchParams(params.toString());
    if (next.trim() === "") out.delete(key);
    else out.set(key, next.trim());
    out.delete(`${prefix}.page`);
    const text = out.toString();
    const target = text ? `${pathname}?${text}` : pathname;
    if (options?.replace) router.replace(target, { scroll: false });
    else router.push(target, { scroll: false });
  };
  return { value, go };
}
