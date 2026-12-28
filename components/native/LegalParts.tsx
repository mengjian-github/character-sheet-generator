import { Fragment } from "react";
import { InlineText, SectionBody, type CopySectionData } from "@/components/native/CopySections";

export type LegalContent = {
  h1?: string;
  title?: string;
  description?: string;
  heroText?: string;
  sections?: CopySectionData[];
  faq?: { question?: string; answer?: string }[];
  ctas?: { label: string; href: string; primary?: boolean }[];
  lastCheckedAt?: string;
  [key: string]: unknown;
};

export function LegalHero({ content }: { content: LegalContent }) {
  return (
    <section className="csg-hero csg-hero-inner">
      <div className="ss-container">
        <h1>{content.h1 ?? content.title}</h1>
        {content.heroText ? (
          <p className="csg-hero-lede">
            <InlineText text={content.heroText} />
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function LegalToc({ sections, label }: { sections: CopySectionData[]; label: string }) {
  return (
    <aside className="csg-toc" aria-label={label}>
      <p className="csg-toc-title">{label}</p>
      <ul>
        {sections.map((section) => (
          <li key={section.id}>
            <a href={`#${section.id}`}>{section.title}</a>
          </li>
        ))}
      </ul>
    </aside>
  );
}

export function LegalArticle({ section }: { section: CopySectionData }) {
  return (
    <section id={section.id} className="csg-prose-section">
      {section.title ? <h2>{section.title}</h2> : null}
      {section.body ? (
        <p>
          <InlineText text={section.body} />
        </p>
      ) : null}
      <SectionBody section={section} />
    </section>
  );
}

export function LegalClosing({ href, label }: { href: string; label: string }) {
  return (
    <section className="ss-section csg-closing" data-section>
      <div className="ss-container csg-closing-inner">
        <a className="csg-btn csg-btn-primary" href={href}>
          {label}
        </a>
      </div>
    </section>
  );
}

export function CtaLinks({ ctas }: { ctas?: { label: string; href: string; primary?: boolean }[] }) {
  if (!ctas?.length) return null;
  return (
    <Fragment>
      {ctas.map((cta) => (
        <a key={cta.href + cta.label} className={`csg-btn ${cta.primary ? "csg-btn-primary" : "csg-btn-secondary"}`} href={cta.href}>
          {cta.label}
        </a>
      ))}
    </Fragment>
  );
}
