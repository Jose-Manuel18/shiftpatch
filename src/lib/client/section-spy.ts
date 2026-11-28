// Which section of a long role page the person is in, for the pinned section links. No React in this file.

export type SectionTop = { id: string; /** The section's top edge, in pixels from the top of the window. */ top: number };

export type SpyOptions = {
  /** The window is scrolled to the very bottom of the page. */
  atBottom?: boolean;
  /** The window's height, to tell whether a section is on screen. */
  viewport?: number;
  /** The section the person just chose in the links. It counts among sections side by side, and at the bottom of the page while it is on screen. */
  chosen?: string;
};

/** Sections whose top edges are this close sit side by side, in one row (the nurse's page on a desk). */
const ROW_SLACK = 2;

/**
 * The section being read: the lowest one whose top edge has reached the line just under the pinned bars. Before any has,
 * the first one. Sections side by side share a top edge, so scrolling cannot tell them apart: the first of the row counts,
 * unless the person just chose another one of that row in the links. At the very bottom the last section counts, even when
 * it is too short to reach the line, unless the person just chose an earlier one that is on screen: choosing "Credential"
 * must not light up "Timesheets".
 */
export function currentSection(sections: SectionTop[], line: number, options: SpyOptions = {}): string | undefined {
  if (sections.length === 0) return undefined;
  if (options.atBottom) {
    const chosen = sections.find((section) => section.id === options.chosen);
    if (chosen && options.viewport !== undefined && chosen.top >= 0 && chosen.top < options.viewport) return chosen.id;
    return sections[sections.length - 1].id;
  }
  const reached = sections.filter((section) => section.top <= line);
  const edge = reached.length > 0 ? Math.max(...reached.map((section) => section.top)) : sections[0].top;
  const row = sections.filter((section) => Math.abs(section.top - edge) <= ROW_SLACK);
  return (row.find((section) => section.id === options.chosen) ?? row[0]).id;
}
