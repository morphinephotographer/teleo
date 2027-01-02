import {
  useId,
  useRef,
  useState,
  useLayoutEffect,
  type ReactNode,
} from "react";
import type { Folder, Script } from "../../../packages/protocol/domain";
import type { Key, Locale } from "./i18n";
import { IMPORT_ACCEPT } from "./import-file";
import { Icon, IconButton } from "./ui";

export type LibraryAction = {
  kind:
    | "newFolder"
    | "renameFolder"
    | "renameScript"
    | "deleteFolder"
    | "deleteScript"
    | "purgeScript";
  id?: string;
  initial?: string;
};

export function LibraryPanel({
  t,
  locale,
  scripts,
  trash,
  folders,
  selected,
  search,
  folder,
  ready,
  settingsOpen,
  settingsContent,
  mobileActions,
  onOpenSettings,
  onCloseSettings,
  onCreate,
  onSearch,
  onFolder,
  onOpen,
  onOpenLast,
  onAction,
  onImport,
  onRestore,
}: {
  t: (key: Key) => string;
  locale: Locale;
  scripts: Script[];
  trash: Script[];
  folders: Folder[];
  selected: string;
  search: string;
  folder: string;
  ready: boolean;
  settingsOpen: boolean;
  settingsContent: ReactNode;
  mobileActions?: ReactNode;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onCreate: () => void;
  onSearch: (value: string) => void;
  onFolder: (id: string) => void;
  onOpen: (id: string) => void;
  onOpenLast: () => void;
  onAction: (action: LibraryAction) => void;
  onImport: (file: File) => void;
  onRestore: (id: string) => Promise<boolean>;
}) {
  const [trashOpen, setTrashOpen] = useState(false);
  const [foldersExpanded, setFoldersExpanded] = useState(true);
  const [restoring, setRestoring] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState(search);
  const searchInput = useRef<HTMLInputElement>(null);
  const settingsToggle = useRef<HTMLButtonElement>(null);
  const settingsBack = useRef<HTMLButtonElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const searchFormId = useId();
  const openSearch = () => {
    setSearchDraft(search);
    setSearchOpen(true);
  };
  const closeSearch = () => {
    setSearchOpen(false);
    requestAnimationFrame(() =>
      searchToggle.current?.focus({ preventScroll: true }),
    );
  };
  useLayoutEffect(() => {
    if (searchOpen) {
      searchInput.current?.focus({ preventScroll: true });
      searchInput.current?.select();
    }
  }, [searchOpen]);

  const listId = useId();
  const foldersId = useId();
  const query = search.toLocaleLowerCase();
  const matches = (s: Script) =>
    `${s.title} ${s.body}`.toLocaleLowerCase().includes(query);
  const visible = (trashOpen ? trash : scripts).filter(
    (s) => matches(s) && (trashOpen || !folder || s.folderId === folder),
  );
  const selectFolder = (id: string) => {
    setTrashOpen(false);
    onFolder(id);
  };
  const rows = (items: Script[], nested = false) => (
    <div className={"script-list" + (nested ? " library-nested" : "")}>
      {items.map((s) => {
        const title = s.title || t("untitled");
        return (
          <div
            className={
              "script-row" +
              (!trashOpen && s.scriptId === selected ? " current-script" : "")
            }
            key={s.scriptId}
          >
            <button
              className={
                "library-document" +
                (!trashOpen && s.scriptId === selected ? " selected" : "")
              }
              aria-current={
                !trashOpen && s.scriptId === selected ? "true" : undefined
              }
              disabled={trashOpen}
              onClick={() => onOpen(s.scriptId)}
            >
              <Icon name="file" />
              <span>
                <strong>{title}</strong>
                <small>
                  {new Intl.DateTimeFormat(locale, {
                    dateStyle: "medium",
                  }).format(new Date(s.updatedAt))}
                </small>
              </span>
            </button>
            <div
              className="library-row-actions"
              role="group"
              aria-label={`${t("documentActions")}: ${title}`}
            >
              {trashOpen ? (
                <>
                  <IconButton
                    name="restart"
                    className="library-action-restore"
                    label={`${t("restore")}: ${title}`}
                    disabled={!!restoring}
                    onClick={async () => {
                      setRestoring(s.scriptId);
                      try {
                        if (await onRestore(s.scriptId)) selectFolder("");
                      } finally {
                        setRestoring(null);
                      }
                    }}
                  />
                  <IconButton
                    name="trash"
                    className="library-action-trash"
                    label={`${t("deleteForever")}: ${title}`}
                    onClick={() =>
                      onAction({ kind: "purgeScript", id: s.scriptId })
                    }
                  />
                </>
              ) : (
                <>
                  <IconButton
                    name="pencil"
                    className="library-action-rename"
                    label={`${t("renameScript")}: ${title}`}
                    onClick={() =>
                      onAction({
                        kind: "renameScript",
                        id: s.scriptId,
                        initial: s.title,
                      })
                    }
                  />
                  <IconButton
                    name="trash"
                    className="library-action-trash"
                    label={`${t("delete")}: ${title}`}
                    onClick={() =>
                      onAction({ kind: "deleteScript", id: s.scriptId })
                    }
                  />
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
  useLayoutEffect(() => {
    if (settingsOpen) settingsBack.current?.focus({ preventScroll: true });
  }, [settingsOpen]);
  const returnToLibrary = () => {
    onCloseSettings();
    requestAnimationFrame(() =>
      settingsToggle.current?.focus({ preventScroll: true }),
    );
  };
  if (settingsOpen)
    return (
      <aside
        className="library library-settings"
        aria-label={t("library")}
        onKeyDown={(event) => {
          if (
            event.key === "Escape" &&
            !event.defaultPrevented &&
            !document.querySelector("dialog[open], [popover]:popover-open")
          ) {
            event.preventDefault();
            event.stopPropagation();
            returnToLibrary();
          }
        }}
      >
        <div className="library-heading library-settings-heading">
          <h2>{t("appSettings")}</h2>
          <button
            type="button"
            ref={settingsBack}
            className="icon-button library-heading-control"
            aria-label={t("back")}
            title={t("back")}
            onClick={returnToLibrary}
          >
            <Icon name="back" />
          </button>
        </div>
        {settingsContent}
      </aside>
    );
  return (
    <aside className="library" aria-label={t("library")}>
      <div className={"library-heading" + (searchOpen ? " searching" : "")}>
        <h2>{t("library")}</h2>
        {searchOpen ? (
          <form
            className="library-heading-search"
            id={searchFormId}
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              onSearch(searchDraft.trim());
              closeSearch();
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                closeSearch();
              }
            }}
          >
            <button
              type="submit"
              className="icon-button library-search-toggle"
              aria-label={t("applySearch")}
              title={t("applySearch")}
            >
              <Icon name="search" />
            </button>
            <input
              ref={searchInput}
              type="search"
              aria-label={t("search")}
              placeholder={t("searchPlaceholder")}
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
            />
            <button
              type="button"
              className="icon-button library-search-close"
              aria-label={t("closeSearch")}
              title={t("closeSearch")}
              onClick={closeSearch}
            >
              <Icon name="close" />
            </button>
          </form>
        ) : (
          <button
            ref={searchToggle}
            type="button"
            className={
              "icon-button library-search-toggle" + (search ? " active" : "")
            }
            aria-label={t("search")}
            aria-expanded={false}
            title={t("search")}
            onClick={openSearch}
          >
            <Icon name="search" />
          </button>
        )}
        {!searchOpen && (
          <button
            ref={settingsToggle}
            type="button"
            className="icon-button library-heading-control library-settings-toggle"
            aria-label={t("appSettings")}
            title={t("appSettings")}
            aria-expanded={false}
            onClick={() => {
              setSearchOpen(false);
              onOpenSettings();
            }}
          >
            <Icon name="settings" />
          </button>
        )}
      </div>
      {!!search && !searchOpen && (
        <button
          type="button"
          className="library-search-filter"
          aria-label={t("clearSearch") + ": " + search}
          title={t("clearSearch")}
          onClick={() => {
            onSearch("");
            searchToggle.current?.focus({ preventScroll: true });
          }}
        >
          <span>{search}</span>
          <Icon name="close" />
        </button>
      )}
      <div className="library-create">
        <button disabled={!ready} onClick={onCreate}>
          {t("newScript")}
        </button>
        <button
          disabled={!ready}
          onClick={() => onAction({ kind: "newFolder" })}
        >
          {t("newFolder")}
        </button>
      </div>
      <div className="library-content">
        <div className="library-all-folders">
          <button
            className="library-folder-button"
            aria-pressed={!trashOpen && !folder}
            onClick={() => {
              selectFolder("");
              setFoldersExpanded(true);
            }}
          >
            <Icon name="folder" />
            <span>{t("allFolders")}</span>
          </button>
          <button
            className="library-folders-toggle"
            aria-label={t(
              foldersExpanded && !trashOpen
                ? "collapseFolders"
                : "expandFolders",
            )}
            aria-expanded={foldersExpanded && !trashOpen}
            aria-controls={foldersId}
            onClick={() => {
              setFoldersExpanded(!(foldersExpanded && !trashOpen));
              selectFolder("");
            }}
          >
            <span
              className={
                "library-disclosure" +
                (foldersExpanded && !trashOpen ? " expanded" : "")
              }
            >
              <Icon name="chevron" />
            </span>
          </button>
        </div>
        <div className="library-scroll" id={listId}>
          {trashOpen ? (
            <>
              <h3 className="library-list-heading">{t("trash")}</h3>
              {rows(visible)}
            </>
          ) : (
            <>
              <div
                className="library-folders"
                id={foldersId}
                hidden={!foldersExpanded}
              >
                {folders.map((f) => (
                  <div className="library-folder-group" key={f.folderId}>
                    <div className="library-folder-row">
                      <button
                        className="library-folder-button"
                        aria-expanded={folder === f.folderId}
                        onClick={() =>
                          selectFolder(folder === f.folderId ? "" : f.folderId)
                        }
                      >
                        <Icon name="folder" />
                        <span>{f.title}</span>
                        <small className="library-folder-count">
                          {
                            scripts.filter((s) => s.folderId === f.folderId)
                              .length
                          }
                        </small>
                        <span
                          className="library-folder-more"
                          aria-hidden="true"
                        >
                          <Icon name="more" />
                        </span>
                      </button>
                      <div
                        className="library-row-actions"
                        role="group"
                        aria-label={`${t("folderActions")}: ${f.title}`}
                      >
                        <IconButton
                          name="pencil"
                          className="library-action-rename"
                          label={`${t("renameFolder")}: ${f.title}`}
                          onClick={() =>
                            onAction({
                              kind: "renameFolder",
                              id: f.folderId,
                              initial: f.title,
                            })
                          }
                        />
                        <IconButton
                          name="trash"
                          className="library-action-trash"
                          label={`${t("deleteFolder")}: ${f.title}`}
                          onClick={() =>
                            onAction({ kind: "deleteFolder", id: f.folderId })
                          }
                        />
                      </div>
                    </div>
                    {folder === f.folderId && rows(visible, true)}
                  </div>
                ))}
              </div>
              {!folder && rows(visible)}
            </>
          )}
          {ready && !visible.length && (
            <p className="library-empty" role="status">
              {t(
                trashOpen ? "trashEmpty" : search ? "noSearchResults" : "empty",
              )}
            </p>
          )}
        </div>
        <button
          className="library-trash-row"
          aria-pressed={trashOpen}
          aria-controls={listId}
          onClick={() => setTrashOpen(!trashOpen)}
        >
          <Icon name="trash" />
          <span>{t("trash")}</span>
          <small>{trash.length}</small>
          <span
            className={"library-disclosure" + (trashOpen ? " expanded" : "")}
          >
            <Icon name="chevron" />
          </span>
        </button>
      </div>
      <div className="library-footer">
        {!trashOpen && mobileActions && (
          <div className="mobile-library-actions">{mobileActions}</div>
        )}
        <input
          ref={input}
          type="file"
          hidden
          disabled={!ready}
          accept={IMPORT_ACCEPT}
          onChange={(e) => {
            if (e.target.files?.[0]) onImport(e.target.files[0]);
            e.target.value = "";
          }}
        />
        <button
          disabled={!ready}
          aria-label={t("import")}
          title={t("importFormats")}
          onClick={() => input.current?.click()}
        >
          <Icon name="import" />
          <span>{t("import")}</span>
        </button>
        <button
          aria-label={t("openLast")}
          title={t("openLast")}
          disabled={!ready || scripts.length === 0}
          onClick={onOpenLast}
        >
          <Icon name="book" />
          <span>{t("openLast")}</span>
        </button>
      </div>
    </aside>
  );
}
