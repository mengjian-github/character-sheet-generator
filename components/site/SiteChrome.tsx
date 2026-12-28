"use client";

import { Fragment } from "react";
import { usePathname } from "next/navigation";
import { Footer, Header } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";

export type ChromeLink = { label?: string; text?: string; title?: string; href: string };
export type ChromeGroup = { title?: string; label?: string; links?: ChromeLink[] };

export type ChromeConfig = {
  brandName?: string;
  siteName?: string;
  brandLogo?: string | null;
  nav?: ChromeLink[];
  footerGroups?: ChromeGroup[];
  footerNote?: string | null;
  language?: string;
};

function linkWords(link: ChromeLink): string {
  return link.label ?? link.text ?? link.title ?? link.href;
}

function normalize(path: string): string {
  if (path.length > 1 && path.endsWith("/")) return path.slice(0, -1);
  return path || "/";
}

function Brand({ config }: { config: ChromeConfig }) {
  const name = config.brandName ?? config.siteName ?? "Character Sheet Generator";
  return (
    <a className="csg-brand" href="/">
      {config.brandLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={config.brandLogo} alt="" width={36} height={36} />
      ) : (
        <span className="csg-brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="32" height="32" focusable="false">
            <rect x="2" y="2" width="28" height="28" rx="6" fill="#FFFDF6" />
            <path d="M21 10.5a8 8 0 1 0 0 11" fill="none" stroke="#172622" strokeWidth="3.2" strokeLinecap="round" />
            <rect x="6" y="24" width="20" height="3" rx="1.5" fill="#C9301C" />
          </svg>
        </span>
      )}
      <span className="csg-brand-name">{name}</span>
    </a>
  );
}

export function SiteHeader({
  config,
  currentPath,
  language,
}: {
  config: ChromeConfig;
  currentPath?: string;
  language?: string;
}) {
  const pathname = usePathname();
  const here = normalize(currentPath ?? pathname ?? "/");
  const lang = language ?? config.language ?? "en";
  const t = uiStringsFor(lang);
  const links = (config.nav ?? []).map((link) => (
    <a
      key={link.href}
      href={link.href}
      aria-current={normalize(link.href) === here ? "page" : undefined}
    >
      {linkWords(link)}
    </a>
  ));
  return (
    <Fragment>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@500;600&family=Public+Sans:wght@400;500;600&display=swap"
      />
      <Header brand={<Brand config={config} />} links={linkGroup} menuLabel={t.menuLabel} className="csg-header" />
    </Fragment>
  );
}

export function SiteFooter({
  config,
  language,
}: {
  config: ChromeConfig;
  language?: string;
}) {
  const lang = language ?? config.language ?? "en";
  const t = uiStringsFor(lang);
  const groups = config.footerGroups ?? [];
  return (
    <Footer
      className="csg-footer"
      smallprint={
        <Fragment>
          <p>{config.footerNote}</p>
          <p className="csg-footer-meta">
            <a href="/">{config.brandName ?? "Character Sheet Generator"}</a>
          </p>
        </Fragment>
      }
    >
      {groups.map((group, index) => (
        <nav key={group.title ?? index} className="csg-footer-col" aria-label={group.title ?? t.footerNavLabel}>
          {group.title ?? group.label ? <h2>{group.title ?? group.label}</h2> : null}
          <ul>
            {(group.links ?? []).map((link) => (
              <li key={link.href}>
                <a href={link.href}>{linkWords(link)}</a>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </Footer>
  );
}
