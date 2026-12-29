import { SiteFooter, SiteHeader, type ChromeConfig } from "@/components/site/SiteChrome";
import { CopySections, InlineText, SectionBody, type CopySectionData } from "@/components/native/CopySections";
import { uiStringsFor } from "@/lib/ui-strings";

type PageProps = {
  content: {
    h1?: string;
    title?: string;
    heroText?: string;
    sections?: CopySectionData[];
    [key: string]: unknown;
  };
  config: ChromeConfig & { language?: string };
  language?: string;
};

export default function GuidePage({ content, config }: PageProps) {
  const language = config.language ?? "en";
  const t = uiStringsFor(language);
  const sections = content.sections ?? [];
  const [first, ...rest] = sections;
  return (
    <>
      <a className="csg-skip" href="#main">
        {t.skipToContent}
      </a>
      <SiteHeader config={config} currentPath="/guide/" />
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
        <section className="ss-section csg-section" data-section id="related">
          <div className="ss-container csg-section-inner">
            <header className="csg-section-head">
              <h2>Need three views of the same character?</h2>
            </header>
            <p className="csg-lede">
              The{" "}
              <a href="/character-turnaround-generator/">
                character turnaround generator
              </a>{" "}
              builds a free front, side and back turnaround board in your browser — the same editor, opened on its three-view turnaround preset.
            </p>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
