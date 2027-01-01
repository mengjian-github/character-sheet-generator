import { SiteFooter, SiteHeader, type ChromeConfig } from "@/components/site/SiteChrome";
import CharacterSheetTool from "@/components/native/CharacterSheetTool";
import { CopySections, FaqList, InlineText, type CopySectionData } from "@/components/native/CopySections";
import { uiStringsFor } from "@/lib/ui-strings";

type PageProps = {
  content: {
    h1?: string;
    title?: string;
    heroText?: string;
    sections?: CopySectionData[];
    faq?: { question?: string; answer?: string }[];
    [key: string]: unknown;
  };
  config: ChromeConfig & { language?: string };
  language?: string;
};

// Tool_variant of the home editor: the same CharacterSheetTool, opened on the
// three-view turnaround preset. No new tool, no sign-in, no upload, no price.
export default function TurnaroundPage({ content, config }: PageProps) {
  const language = config.language ?? "en";
  const t = uiStringsFor(language);
  const sections = content.sections ?? [];
  return (
    <>
      <a className="csg-skip" href="#tool">
        {t.skipToContent}
      </a>
      <SiteHeader config={config} currentPath="/character-turnaround-generator/" />
      <main id="main">
        <section className="csg-hero csg-hero-tool">
          <div className="ss-container">
            <h1 className="csg-hero-title">{content.h1 ?? content.title}</h1>
            {content.heroText ? (
              <p className="csg-hero-lede">
                <InlineText text={content.heroText} />
              </p>
            ) : null}
            <CharacterSheetTool t={t} initialPreset="turnaround" />
          </div>
        </section>
        <CopySections sections={sections} idFor={(id) => (id === "tool" ? "editor-guide" : id)} />
        {content.faq?.length ? (
          <section className="ss-section csg-section csg-band" data-section id="faq">
            <div className="ss-container csg-section-inner">
              <header className="csg-section-head">
                <h2>{t.faqTitle}</h2>
              </header>
              <FaqList items={content.faq} />
            </div>
          </section>
        ) : null}
        <section className="ss-section csg-closing" data-section>
          <div className="ss-container csg-closing-inner">
            <h2>{t.closingTitle}</h2>
            <p>{t.closingBody}</p>
            <a className="csg-btn csg-btn-primary" href="#tool">
              {t.backToEditor}
            </a>
            <p className="csg-related">
              New to turnarounds? Read the{" "}
              <a href="/guide/">full character sheet guide</a> for the whole reference-sheet workflow. For a handoff page with expressions and palette, the same editor also works as a{" "}
              <a href="/oc-sheet-maker/">ref sheet template</a> on its OC profile preset.
            </p>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
