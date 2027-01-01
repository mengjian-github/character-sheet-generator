import { SiteFooter, SiteHeader, type ChromeConfig } from "@/components/site/SiteChrome";
import CharacterSheetTool from "@/components/native/CharacterSheetTool";
import { CopySections, InlineText, type CopySectionData } from "@/components/native/CopySections";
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
  return (
    <>
      <a className="csg-skip" href="#tool">
        {t.skipToContent}
      </a>
      <SiteHeader config={config} currentPath="/guide/" />
      <main id="main">
        <section className="csg-hero csg-hero-tool csg-hero-inner">
          <div className="ss-container">
            <h1 className="csg-hero-title">{content.h1 ?? content.title}</h1>
            <p className="csg-hero-lede">
              You&apos;ll use the site editor below: preset layouts, six view slots, palette and note fields, and an in-browser 3000×2000 PNG export — nothing is uploaded.
            </p>
            <CharacterSheetTool t={t} initialPreset="oc-profile" />
          </div>
        </section>
        {content.heroText ? (
          <div className="ss-container csg-guide-intro">
            <p className="csg-lede">
              <InlineText text={content.heroText} />
            </p>
          </div>
        ) : null}
        <CopySections sections={sections} />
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
              builds a free front, side and back turnaround board in your browser — the same editor, opened on its three-view turnaround preset. Making a full character handoff page with expressions and swatches? Open the{" "}
              <a href="/oc-sheet-maker/">ref sheet template</a> in the same editor on its OC profile preset.
            </p>
          </div>
        </section>
        <section className="ss-section csg-closing" data-section>
          <div className="ss-container csg-closing-inner">
            <div>
              <h2>Ready to lay out your own character?</h2>
              <p>Jump back up to the editor, drop in your views and export a fresh 3000×2000 PNG sheet in your browser.</p>
            </div>
            <a className="csg-btn csg-btn-primary" href="#tool">
              Back to the reference sheet editor
            </a>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
