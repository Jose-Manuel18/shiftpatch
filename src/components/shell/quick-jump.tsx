"use client";

// The quick jump (DESIGN.md "Navigation"): the one overlay. A search field over a short list grouped as People, Shifts and
// On this page. Arrow keys move, Enter opens, Escape closes and returns focus. It is a native `<dialog>`, so the page behind it
// is inert and Tab stays inside. The field is a combobox and the list a listbox: the highlighted line is announced through
// `aria-activedescendant`, and focus never leaves the field.
//
// Everything typed goes to the server, 200 ms after typing stops (`jumpRequests`); a late answer for an older query is dropped.

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { track } from "@/lib/client/analytics";
import { api, ApiError } from "@/lib/client/api";
import { parsePeople } from "@/lib/client/directory";
import {
  JUMP_DEBOUNCE_MS,
  announce,
  buildGroups,
  emptyResults,
  flatten,
  isMoveKey,
  jumpReducer,
  jumpRequests,
  moveSelection,
  normalizeQuery,
  parseShifts,
  reconcileSelection,
  type JumpItem,
  type JumpSection,
} from "@/lib/client/quick-jump";
import { CloseIcon, SearchIcon } from "@/components/ui/icons";
import { useSession } from "./session";

type Jump = {
  open: () => void;
  /** The page says which sections it has, so "On this page" can list them. Pass `[]`-free stable arrays. */
  setSections: (sections: readonly JumpSection[]) => void;
};

const JumpContext = createContext<Jump | null>(null);

export function useQuickJump(): Jump {
  const context = useContext(JumpContext);
  if (!context) throw new Error("useQuickJump needs a QuickJumpProvider");
  return context;
}

/** A page registers its sections for "On this page", and takes them back when it goes. */
export function useJumpSections(sections: readonly JumpSection[]) {
  const { setSections } = useQuickJump();
  const key = JSON.stringify(sections);
  useEffect(() => {
    setSections(JSON.parse(key) as JumpSection[]);
    return () => setSections([]);
  }, [key, setSections]);
}

export function QuickJumpProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [sections, setSectionList] = useState<readonly JumpSection[]>([]);
  const open = useCallback(() => setOpen(true), []);
  const setSections = useCallback((next: readonly JumpSection[]) => setSectionList(next), []);

  // Cmd+K on a Mac, Ctrl+K elsewhere. Pressed again it closes.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        setOpen((current) => !current);
        return;
      }
      // "/" puts the cursor in the search of the section being read (DESIGN.md "Keyboard"), unless the person is typing.
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTyping(event.target) && !document.querySelector("dialog[open]")) {
        const search = searchInView();
        if (!search) return;
        event.preventDefault();
        search.focus();
        search.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Counts each time the dialog opens, whichever way (the button, Cmd+K or Ctrl+K). Nothing typed in it is ever sent.
  useEffect(() => {
    if (isOpen) track.quickJumpOpened();
  }, [isOpen]);

  const value = useMemo(() => ({ open, setSections }), [open, setSections]);
  return (
    <JumpContext.Provider value={value}>
      {children}
      {isOpen && <JumpDialog sections={sections} onClose={() => setOpen(false)} />}
    </JumpContext.Provider>
  );
}

/** A key pressed here is text, not a shortcut. */
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** The search field of the section the links mark as being read, or the first search field on the page. */
function searchInView(): HTMLInputElement | null {
  const current = document.querySelector<HTMLAnchorElement>('.sectionbar a[aria-current="location"]')?.hash;
  const inSection = current ? document.querySelector<HTMLInputElement>(`${current} .toolbar input[type="search"]`) : null;
  return inSection ?? document.querySelector<HTMLInputElement>('.toolbar input[type="search"]');
}

const noSubscription = () => () => undefined;
/** "⌘K" on Apple devices, "Ctrl K" elsewhere. The server cannot know, so it renders "Ctrl K" and the browser corrects it. */
function useShortcutLabel(): string {
  return useSyncExternalStore(
    noSubscription,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

/** The button in the top bar, after the wordmark. On a phone it is the magnifier alone, 44 px tall. */
export function QuickJumpButton() {
  const { open } = useQuickJump();
  const shortcut = useShortcutLabel();
  return (
    <button className="jump" type="button" onClick={open} aria-label={`Search or jump to, shortcut ${shortcut}`} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K">
      <SearchIcon />
      {/* On a phone the words are not drawn, so the name is on the button itself. */}
      <span className="jump-label">Search or jump to</span>
      <kbd aria-hidden="true">{shortcut}</kbd>
    </button>
  );
}

function JumpDialog({ sections, onClose }: { sections: readonly JumpSection[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<Element | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user } = useSession();
  const viewer = user?.role ?? "nurse";
  const userId = user?.id;
  const ids = useId();
  const listId = `${ids}-list`;

  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [results, dispatch] = useReducer(jumpReducer, emptyResults);
  const [selectedKey, setSelectedKey] = useState<string | undefined>();

  // Open as a modal, and put the cursor in the field. Remember who opened it, so closing gives focus back.
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    opener.current = document.activeElement;
    node.showModal();
    field.current?.focus();
    // Escape fires `cancel` synchronously before the queued `close` event: closing through React avoids a race where a quick
    // second Cmd/Ctrl+K toggles `isOpen` off before the queued `close` arrives.
    const cancelled = (event: Event) => {
      event.preventDefault();
      closeRef.current();
    };
    const closed = () => {
      if (!node.open) closeRef.current();
    };
    node.addEventListener("cancel", cancelled);
    node.addEventListener("close", closed);
    return () => {
      node.removeEventListener("cancel", cancelled);
      node.removeEventListener("close", closed);
      if (node.open) node.close();
      // Focus goes back to what opened it. When nothing had focus (Safari does not focus a button on click, and Cmd+K can be pressed
      // anywhere) it goes to the button in the top bar, so a keyboard never lands on the top of the page.
      const was = opener.current;
      const back = was instanceof HTMLElement && was !== document.body && was.isConnected ? was : document.querySelector<HTMLElement>("button.jump");
      back?.focus({ preventScroll: true });
    };
  }, []);

  // Debounce what was typed.
  useEffect(() => {
    const next = normalizeQuery(text);
    if (next === query) return;
    const timer = window.setTimeout(() => setQuery(next), next === "" ? 0 : JUMP_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text, query]);

  // Ask the server. Each request carries its own query, so a late answer for an older one is dropped by the reducer.
  useEffect(() => {
    const requests = jumpRequests(query, viewer, userId);
    dispatch({ type: "search", query, requests: requests.length });
    const abort = new AbortController();
    for (const request of requests) {
      api
        .get(request.path, request.query, { signal: abort.signal })
        .then(({ data, total }) => {
          if (request.group === "people") dispatch({ type: "people", query, people: parsePeople(data), total });
          else dispatch({ type: "shifts", query, shifts: parseShifts(data), total });
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          if (error instanceof ApiError && error.status === 401) return;
          dispatch({ type: "failed", query, message: error instanceof Error ? error.message : "Unknown error" });
        });
    }
    return () => abort.abort();
  }, [query, viewer, userId]);

  const groups = useMemo(
    () => buildGroups({ query, results, sections, pathname, params }),
    [query, results, sections, pathname, params],
  );
  const items = useMemo(() => flatten(groups), [groups]);
  const index = reconcileSelection(selectedKey, items);
  const selected = index >= 0 ? items[index] : undefined;
  const searching = results.pending > 0;

  function choose(item: JumpItem) {
    onClose();
    if (item.target.kind === "href") {
      router.push(item.target.href);
      return;
    }
    const id = item.target.id;
    // After the dialog is gone: scroll to the section and put focus on its heading, so a keyboard continues from there.
    window.requestAnimationFrame(() => {
      const section = document.getElementById(id);
      if (!section) return;
      section.scrollIntoView({ block: "start" });
      const heading = section.querySelector<HTMLElement>("h2");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (isMoveKey(event.key)) {
      event.preventDefault();
      const next = moveSelection(index, items.length, event.key);
      setSelectedKey(items[next]?.key);
      document.getElementById(`${ids}-${items[next]?.key}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && selected) {
      event.preventDefault();
      choose(selected);
    }
  }

  const optionId = (item: JumpItem) => `${ids}-${item.key}`;

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Search or jump to"
      onClick={(event) => {
        // A click on the backdrop (the dialog element itself, outside its box) closes it.
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="q">
        <SearchIcon />
        <input
          ref={field}
          type="text"
          role="combobox"
          aria-label="Search or jump to"
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-activedescendant={selected ? optionId(selected) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={100}
          placeholder={viewer === "admin" ? "Nurse, agency, email, shift id or section" : viewer === "agency" ? "Your shift id, role, nurse or section" : "Shift id, role, agency or section"}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {/* A phone has no Escape key, and the results can cover the backdrop: the way out is a button. */}
        <button type="button" className="palette-close" aria-label="Close search" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      <div className="sr-only" role="status">
        {announce(items.length, searching, query)}
      </div>
      <div className="results">
        <div id={listId} role="listbox" aria-label="Results" aria-busy={searching || undefined}>
        {groups.map((group) => (
          <div key={group.name} role="group" aria-labelledby={`${ids}-${group.name}`}>
            {/* The group's name. Not a heading: a listbox may hold only groups and options, and the group is named by this line. */}
            <div className="group-name" role="presentation" id={`${ids}-${group.name}`}>
              {group.label}
            </div>
            {group.items.map((item) => (
              <div
                key={item.key}
                id={optionId(item)}
                role="option"
                aria-selected={item === selected}
                className="opt"
                onMouseMove={() => selectedKey !== item.key && setSelectedKey(item.key)}
                onClick={() => choose(item)}
              >
                <span className={item.mono ? "mono" : "strong"}>{item.primary}</span>
                {item.secondary && <span className={item.group === "people" ? "mono muted" : "muted"}>{item.secondary}</span>}
                <span className="hint muted">{item.hint}</span>
              </div>
            ))}
          </div>
        ))}
        </div>
        {items.length === 0 && query !== "" && !searching && (
          <p className="none" role={results.error ? "alert" : undefined}>
            {results.error ? `The search did not load. The server answered: ${results.error}` : `Nothing matches “${query}”.`}
          </p>
        )}
        {items.length === 0 && query !== "" && searching && <p className="none">Searching</p>}
        {items.length > 0 && results.error && (
          <p className="none" role="alert">
            Part of the search did not load. The server answered: {results.error}
          </p>
        )}
      </div>
      <div className="keys" aria-hidden="true">
        <span>
          <kbd>↑</kbd> <kbd>↓</kbd> move
        </span>
        <span>
          <kbd>Enter</kbd> open
        </span>
        <span>
          <kbd>Esc</kbd> close
        </span>
      </div>
    </dialog>
  );
}
