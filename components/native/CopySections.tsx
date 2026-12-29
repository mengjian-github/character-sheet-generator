import { Fragment, type ReactNode } from "react";
import type { PageSection } from "@/lib/content";

export type CopyStep = { title?: string; body?: string };
// Page sections come from the content data plane's approved copy
// (lib/content.ts, client-safe types). Keep the approved shape, not a
// parallel one: PageTable's rows carry cells, PageImage carries src/alt.
export type CopySectionData = PageSection;
export type { PageTable as CopyTableData } from "@/lib/content";

/** Render "[label](/href)" links inside approved copy as real anchors. */
export function InlineText({ text }: { text: string }): ReactNode {
  const parts: ReactNode[] = [];
  // Links "[label](href)" and emphasis "**phrase**" from approved copy.
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[2] !== undefined) {
      parts.push(
        <a key={`l${key++}`} href={match[2]}>
          {match[1]}
        </a>,
      );
    } else {
      parts.push(<strong key={`s${key++}`}>{match[3]}</strong>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <Fragment>{parts}</Fragment>;
}

function isStep(item: CopyStep | string): item is CopyStep {
  return typeof item === "object" && item !== null;
}

export function SectionBody({ section }: { section: CopySectionData }) {
  const items = section.items ?? [];
  const steps = section.steps ?? [];
  const objectItems = items.filter(isStep);
  return (
    <Fragment>
      {steps.length ? (
        <ol className="csg-steps">
          {steps.map((step, index) => (
            <li key={index}>
              {step.title ? <h3>{step.title}</h3> : null}
              {step.body ? (
                <p>
                  <InlineText text={step.body} />
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      {objectItems.length ? (
        <ul className="csg-list">
          {objectItems.map((item, index) => (
            <li key={index}>
              {item.title ? <strong>{item.title}</strong> : null}
              {item.title && item.body ? " — " : null}
              {item.body ? <InlineText text={item.body} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {section.table && Array.isArray(section.table.rows) && section.table.rows.length ? (
        <div className="ss-scroll">
          <table className="csg-table">
            {section.table.caption ? <caption>{section.table.caption}</caption> : null}
            {section.table.columns?.length ? (
              <thead>
                <tr>
                  {section.table.columns.map((cell, index) => (
                    <th key={index} scope="col">
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {section.table.rows.map((row, rowIndex) => (
                <tr key={row.recordKey ?? rowIndex}>
                  {row.cells.map((cell, cellIndex) => (
                    <td key={cellIndex}>
                      <InlineText text={String(cell)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {section.image?.src ? (
        <figure className="csg-figure">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={section.image.src} alt={section.image.alt} loading="lazy" />
          {section.image.caption ? <figcaption>{section.image.caption}</figcaption> : null}
        </figure>
      ) : null}
    </Fragment>
  );
}

export function CopySections({
  sections,
  idFor,
  tone = true,
}: {
  sections: CopySectionData[];
  idFor?: (id: string) => string;
  tone?: boolean;
}) {
  return (
    <Fragment>
      {sections.map((section, index) => (
        <section
          key={section.id}
          id={idFor ? idFor(section.id) : section.id}
          className={`ss-section csg-section${tone && index % 2 === 1 ? " csg-band" : ""}`}
          data-section
        >
          <div className="ss-container csg-section-inner">
            <header className="csg-section-head">
              {section.title ? <h2>{section.title}</h2> : null}
              {section.body ? (
                <p className="csg-lede">
                  <InlineText text={section.body} />
                </p>
              ) : null}
              {section.body2 ? (
                <p className="csg-lede">
                  <InlineText text={section.body2} />
                </p>
              ) : null}
            </header>
            <SectionBody section={section} />
          </div>
        </section>
      ))}
    </Fragment>
  );
}

export function FaqList({ items }: { items: { question?: string; answer?: string; q?: string; a?: string }[] }) {
  return (
    <div className="csg-faq">
      {items.map((item, index) => {
        const q = item.question ?? item.q ?? "";
        const a = item.answer ?? item.a ?? "";
        return (
          <details key={index}>
            <summary>{q}</summary>
            <p>
              <InlineText text={a} />
            </p>
          </details>
        );
      })}
    </div>
  );
}
