import { SiteFooter, SiteHeader, type ChromeConfig } from "@/components/site/SiteChrome";
import ContactForm from "@/components/native/ContactForm";
import { CopySections, InlineText, SectionBody, type CopySectionData } from "@/components/native/CopySections";
import { uiStringsFor } from "@/lib/ui-strings";

type PageProps = {
  content: {
    h1?: string;
    title?: string;
    heroText?: string;
    sections?: CopySectionData[];
    ctas?: { label: string; href: string; primary?: boolean }[];
    [key: string]: unknown;
  };
  config: ChromeConfig & { language?: string };
  language?: string;
};

export default function ContactPage({ content, config }: PageProps) {
  const language = config.language ?? "en";
  const t = uiStringsFor(language);
  const sections = content.sections ?? [];
  const [first, ...rest] = sections;
  return (
    <>
      <a className="csg-skip" href="#main">
        {t.skipToContent}
      </a>
      <SiteHeader config={config} currentPath="/contact/" />
      <main id="main">
        <section className="csg-hero csg-hero-inner">
          <div className="ss-container csg-contact-hero">
            <div className="csg-contact-intro">
              <h1>{content.h1 ?? content.title}</h1>
              {content.heroText ? (
                <p className="csg-hero-lede">
                  <InlineText text={content.heroText} />
                </p>
              ) : null}
            </div>
            <div className="csg-contact-card">
              <ContactForm t={t} />
            </div>
          </div>
        </section>
        {first ? (
          <section className="ss-section csg-section" data-section id={first.id}>
            <div className="ss-container csg-section-inner">
              <header className="csg-section-head">
                {first.title ? <h2>{first.title}</h2> : null}
                {first.body ? (
                  <p className="csg-lede">
                    <InlineText text={first.body} />
                  </p>
                ) : null}
              </header>
              <SectionBody section={first} />
            </div>
          </section>
        ) : null}
        <CopySections sections={rest} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
