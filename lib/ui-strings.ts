// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  toolLabel: "Character sheet editor",
  chooseImages: "Choose images",
  dropHint: "Drop PNG, JPEG or WebP images here — they fill the views in order",
  trySample: "Try sample",
  startBlank: "Start blank",
  exportPng: "Export PNG",
  saveProject: "Save project (.json)",
  presetLabel: "Template",
  presetProfile: "OC profile",
  presetTurnaround: "Turnaround",
  presetExpression: "Expression sheet",
  nameLabel: "Character name",
  traitsLabel: "Traits",
  notesLabel: "Notes",
  paletteLabel: "Palette",
  paletteAria: "Palette as text — one hex per colour, comma separated",
  swatchAria: "Swatch",
  namePlaceholder: "Pip",
  traitsPlaceholder: "Courier · 22 · quick on her feet",
  notesPlaceholder: "Colour notes, scars, prop details…",
  notReadyHint: "Add a name or drop an image to build the sheet",
  errorUnsupported: "PNG, JPEG or WebP only — {name} was skipped",
  errorRead: "That file could not be read. Try a smaller image.",
  statusEmpty: "Blank 3000×2000 artboard ready",
  statusReady: "{views} views placed — 3000×2000 artboard",
  statusExported: "Sheet exported as {file}",
  viewsLabel: "Views",
  sizeLabel: "Artboard",
  slotFront: "Front",
  slotSide: "Profile / Side",
  slotBack: "Back",
  slotExpr1: "Expression 1",
  slotExpr2: "Expression 2",
  slotExpr3: "Expression 3",
  slotEmpty: "empty",
  slotAddLabel: "Add",
  openProject: "Open project",
  notesTitle: "Notes",
  guideLink: "How to lay out a clean ref sheet",
  sampleMark: "Sample sheet drawn by the editor",
  swapSlot: "Replace",
  clearSlot: "Clear",
  skipToContent: "Skip to content",
  menuLabel: "Menu",
  primaryNavLabel: "Primary",
  footerNavLabel: "Footer",
  onThisPage: "On this page",
  backToEditor: "Export your ref sheet",
  contactName: "Your name",
  contactEmail: "Your email",
  contactMessage: "Your message",
  contactMessageHint: "What happened, what you expected, and which browser you use.",
  contactSubmit: "Send message",
  contactSending: "Sending…",
  contactSent: "Thanks — your message was stored. Replies come to the email you gave.",
  contactFailed: "Your message could not be sent. Check the connection and try again.",
  contactRequired: "Add your email and a message before sending.",
  contactInvalidEmail: "Enter an email address a reply can reach.",
  faqTitle: "Questions people ask",
  closingTitle: "Make your character sheet",
  closingBody: "Place your own views, name the character and export a clean 3000×2000 PNG.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
