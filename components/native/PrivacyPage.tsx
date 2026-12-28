import { SiteFooter, SiteHeader, type ChromeConfig } from "@/components/site/SiteChrome";
import { LegalArticle, LegalHero, LegalToc, type LegalContent } from "@/components/native/LegalParts";
import { uiStringsFor } from "@/lib/ui-strings";

type PageProps = {
  content: LegalContent;
  config: ChromeConfig & { language?: string };
  language?: string;
};

export default function PrivacyPage({ content, config }: PageProps) {
  const language = config.language ?? "en";
  const t = uiStringsFor(language);
  const sections = content.sections ?? [];
  return (
    <>
      <a className="csg-skip" href="#main">
        {t.skipToContent}
      </a>
      <SiteHeader config={config} currentPath="/privacy/" />
      <main id="main">
        <LegalHero content={content} />
        <div className="ss-section csg-legal">
          <div className="ss-container csg-legal-grid">
            <LegalToc sections={sections} label={t.onThisPage} />
            <article className="csg-prose">
              {sections.map((section) => (
                <LegalArticle key={section.id} section={section} />
              ))}
            </article>
          </div>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
