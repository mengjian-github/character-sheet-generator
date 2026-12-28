"use client";

// The site's measurement tags, mounted once in the rendered body. Renders
// nothing; on a production build only, the effect reads the owner's
// analyticsTags from lib/site-config.json and appends each vendor tag to
// document.head. Preview and dev builds load no analytics at all.
import { useEffect } from "react";
import { siteConfig } from "../lib/site-config";

export default function AnalyticsLoader() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;
    const head = document.head;
    const add = (script: HTMLScriptElement, marker: string) => {
      if (head.querySelector(`script[data-shipsite-analytics="${marker}"]`)) return;
      script.setAttribute("data-shipsite-analytics", marker);
      head.appendChild(script);
    };

    const ga4 = typeof tags.ga4 === "string" ? tags.ga4.trim() : "";
    if (ga4) {
      const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag(...args: unknown[]) {
        w.dataLayer!.push(args);
      };
      w.gtag("js", new Date());
      w.gtag("config", ga4);
      const script = document.createElement("script");
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`;
      script.async = true;
      add(script, `ga4:${ga4}`);
    }

    const clarity = typeof tags.clarity === "string" ? tags.clarity.trim() : "";
    if (clarity) {
      const w = window as unknown as { clarity?: ((...args: unknown[]) => void) & { q?: unknown[] } };
      w.clarity =
        w.clarity ||
        function clarity(...args: unknown[]) {
          (w.clarity!.q = w.clarity!.q || []).push(args);
        };
      const script = document.createElement("script");
      script.src = `https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`;
      script.async = true;
      add(script, `clarity:${clarity}`);
    }

    const gtm = typeof tags.gtm === "string" ? tags.gtm.trim() : "";
    if (gtm) {
      const w = window as unknown as { dataLayer?: unknown[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      const script = document.createElement("script");
      script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`;
      script.async = true;
      add(script, `gtm:${gtm}`);
    }

    const cfToken = typeof tags.cloudflare === "string" ? tags.cloudflare.trim() : "";
    if (cfToken) {
      const script = document.createElement("script");
      script.src = "https://static.cloudflareinsights.com/beacon.min.js";
      script.defer = true;
      script.setAttribute("data-cf-beacon", JSON.stringify({ token: cfToken }));
      add(script, `cloudflare:${cfToken}`);
    }

    const plausible = tags.plausible as { src?: string; domain?: string } | undefined;
    if (plausible && typeof plausible.src === "string" && plausible.src) {
      try {
        if (new URL(plausible.src).protocol !== "https:") return;
      } catch {
        return;
      }
      const script = document.createElement("script");
      script.src = plausible.src;
      script.defer = true;
      if (typeof plausible.domain === "string" && plausible.domain) {
        script.setAttribute("data-domain", plausible.domain);
      }
      add(script, `plausible:${plausible.src}`);
    }
  }, []);

  return null;
}
