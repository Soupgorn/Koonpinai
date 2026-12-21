"use client";
import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { SiteHeader } from "./site-header";

export function SiteChrome({
  children,
  ...headerProps
}: React.ComponentProps<typeof SiteHeader> & { children: React.ReactNode }) {
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  useLayoutEffect(() => {
    const previous = previousPath.current;
    previousPath.current = pathname;
    if (previous === pathname || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const depth = (path: string) => path.split("/").filter(Boolean).length;
    const direction = Math.sign(depth(pathname) - depth(previous));
    let animation: Animation | undefined;
    const enter = () => {
      const main = document.querySelector<HTMLElement>("main");
      if (!main || main.getAttribute("aria-busy") === "true") return false;
      const tokens = getComputedStyle(main);
      const targetOffset = Number.parseFloat(tokens.getPropertyValue("--motion-distance-sm"));
      const bounds = main.getBoundingClientRect();
      const room = direction > 0 ? document.documentElement.clientWidth - bounds.right : bounds.left;
      const offset = Math.min(targetOffset, Math.max(0, room));
      animation = main.animate(
        [{ opacity: 0.78, translate: `${direction * offset}px 0` }, { opacity: 1, translate: "0 0" }],
        {
          duration: Number.parseFloat(tokens.getPropertyValue("--motion-enter")),
          easing: tokens.getPropertyValue("--motion-ease-out").trim(),
        },
      );
      return true;
    };
    // Streamed routes may commit their loading shell before the destination.
    let observer: MutationObserver | undefined;
    if (!enter()) {
      observer = new MutationObserver(() => {
        if (enter()) observer?.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-busy"] });
    }
    return () => {
      observer?.disconnect();
      animation?.cancel();
    };
  }, [pathname]);
  if (pathname === "/login") return children;
  return (
    <>
      <SiteHeader {...headerProps} />
      {children}
    </>
  );
}
