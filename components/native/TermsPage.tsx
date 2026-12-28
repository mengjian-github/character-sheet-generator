import { SiteFooter, SiteHeader, type ChromeConfig } from "@/components/site/SiteChrome";
import { LegalArticle, LegalClosing, LegalHero, type LegalContent } from "@/components/native/LegalParts";
import { uiStringsFor } from "@/lib/ui-strings";

type PageProps = {
  content: LegalContent;
  config: ChromeConfig & { language?: string };
  language?: string;
};

export default function TermsPage({ content, config }: PageProps) {
  const language = config.language ?? "en";
  const t = uiStringsFor(language);
  const sections = content.sections ?? [];
  return (
    <>
      <a className="csg-skip" href="#main">
        {t.skipToContent}
      </a>
      <SiteHeader config={config} currentPath="/terms/" />
      <main id="main">
        <LegalHero content={content} />
        <div className="ss-section csg-legal csg-legal-terms">
          <div className="ss-container csg-prose csg-prose-narrow">
            {sections.map((section) => (
              <LegalArticle key={section.id} section={section} />
            ))}
          </div>
        </div>
        <LegalClosing href="/#tool" label={t.backToEditor} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
