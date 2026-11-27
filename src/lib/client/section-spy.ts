// Which section of a long role page the person is in, for the pinned section links. No React in this file.

export type SectionTop = { id: string; /** The section's top edge, in pixels from the top of the window. */ top: number };

export type SpyOptions = {
  /** The window is scrolled to the very bottom of the page. */
  atBottom?: boolean;
  /** The window's height, to tell whether a section is on screen. */
  viewport?: number;
  /** The section the person just chose in the links. At the bottom of the page it counts while it is on screen. */
  chosen?: string;
};

/**
 * The section being read: the last one whose top edge has reached the line just under the pinned bars. Before any has,
 * the first one. At the very bottom the last section counts, even when it is too short to reach the line, unless the
 * person just chose an earlier one that is on screen: choosing "Credential" must not light up "Timesheets".
 */
export function currentSection(sections: SectionTop[], line: number, options: SpyOptions = {}): string | undefined {
  if (sections.length === 0) return undefined;
  if (options.atBottom) {
    const chosen = sections.find((section) => section.id === options.chosen);
    if (chosen && options.viewport !== undefined && chosen.top >= 0 && chosen.top < options.viewport) return chosen.id;
    return sections[sections.length - 1].id;
  }
  let current = sections[0].id;
  for (const section of sections) if (section.top <= line) current = section.id;
  return current;
}
