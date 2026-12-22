"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CalendarRange, ChevronRight, UserRound, Users } from "lucide-react";
import { yearBadge } from "@/lib/year";
import { ThemeControl } from "./theme-provider";
import { usePersonalPreview } from "./personal-preview-provider";
import { BrandLogo } from "./brand";
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Koonpinai home">
      <BrandLogo />
    </Link>
  );
}
export function SiteHeader({
  showAdmin = false,
  showPreview = false,
  fictional = false,
  viewer,
}: {
  showAdmin?: boolean;
  showPreview?: boolean;
  fictional?: boolean;
  viewer?: { nickname: string; year: number | null };
}) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const { profile: previewProfile } = usePersonalPreview();
  const profile = viewer ?? previewProfile;
  const entry = [
    "/login",
    "/onboarding",
    "/onboarding/policy",
    "/pending-approval",
  ].includes(pathname);
  const timetable = pathname.startsWith("/my-timetable");
  const account = pathname === "/account";
  const links = [
    {
      href: "/",
      label: "Friends",
      icon: Users,
      active: pathname === "/" || pathname.startsWith("/friends/"),
    },
    {
      href: "/everyone",
      label: "Everyone",
      icon: CalendarRange,
      active: pathname === "/everyone",
    },
    ...(showPreview
      ? [
          {
            href: "/my-timetable",
            label: "My Timetable",
            icon: CalendarDays,
            active: timetable,
          },
        ]
      : []),
  ];
  return (
    <>
      <header
        className={`topbar ${entry ? "entry-header" : ""}`}
        data-scrolled={scrolled ? "true" : undefined}
      >
        <Brand />
        {!entry && (
          <nav className="desktop-nav" aria-label="Main navigation">
            {links.map(({ href, label, icon: Icon, active }) => (
              <Link
                key={href}
                href={href}
                className={active ? "active" : ""}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={18} />
                {label}
              </Link>
            ))}
            {showAdmin && (
              <Link
                href="/admin"
                className={pathname.startsWith("/admin") ? "active" : ""}
                aria-current={pathname.startsWith("/admin") ? "page" : undefined}
              >
                Admin
              </Link>
            )}
          </nav>
        )}
        <div className="header-right">
          {fictional && <span className="fixture-badge">Development sample</span>}
          <ThemeControl />
          {!entry &&
            (showPreview ? (
              <Link
                className="account"
                href="/account"
                aria-label="Account settings"
              >
                <span className="avatar avatar-4 small">
                  {yearBadge(profile.year)}
                </span>
                <span>
                  {profile.nickname}
                  <ChevronRight size={13} />
                </span>
              </Link>
            ) : (
              <Link className="button button-primary" href="/login">
                Sign in
              </Link>
            ))}
        </div>
      </header>
      {!entry && (
        <nav className="bottom-nav" aria-label="Mobile navigation">
          {links.map(({ href, label, icon: Icon, active }) => (
            <Link
              key={href}
              href={href}
              className={active ? "active" : ""}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={22} />
              {label}
            </Link>
          ))}
          <Link
            href={showPreview ? "/account" : "/login"}
            className={account ? "active" : ""}
            aria-current={account ? "page" : undefined}
          >
            <UserRound size={22} />
            Account
          </Link>
        </nav>
      )}
    </>
  );
}
