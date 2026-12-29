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
// OC profile preset. No new tool, no sign-in, no upload, no price.
export default function OcSheetMakerPage({ content, config }: PageProps) {
  const language = config.language ?? "en";
  const t = uiStringsFor(language);
  const sections = content.sections ?? [];
  return (
    <>
      <a className="csg-skip" href="#tool">
        {t.skipToContent}
      </a>
      <SiteHeader config={config} currentPath="/oc-sheet-maker/" />
      <main id="main">
        <section className="csg-hero csg-hero-tool">
          <div className="ss-container">
            <h1 className="csg-hero-title">{content.h1 ?? content.title}</h1>
            {content.heroText ? (
              <p className="csg-hero-lede">
                <InlineText text={content.heroText} />
              </p>
            ) : null}
            <CharacterSheetTool t={t} initialPreset="oc-profile" />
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
              Building a dedicated three-view sheet instead? The{" "}
              <a href="/character-turnaround-generator/">
                character turnaround generator
              </a>{" "}
              opens the same editor on its turnaround preset.
            </p>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
