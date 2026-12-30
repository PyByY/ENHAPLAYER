import { ArrowDownToLine, FolderOpen, Search, X } from 'lucide-react';

export function TopBar({ ctx, title, searchRef }) {
  return (
    <header className="topbar">
      <h1 className="topbar-title">{title}</h1>
      <div className="topbar-actions">
        <div className="search-box">
          <Search size={17} strokeWidth={2} className="search-icon" aria-hidden="true" />
          <input
            ref={searchRef}
            id="global-search"
            type="text"
            placeholder="Search your library…"
            aria-label="Search your library"
            value={ctx.search}
            onChange={(event) => ctx.setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                ctx.clearSearch();
                event.currentTarget.blur();
              }
            }}
            autoComplete="off"
            spellCheck={false}
          />
          {ctx.search ? (
            <button
              type="button"
              className="search-clear"
              aria-label="Clear search"
              title="Clear search"
              onClick={() => ctx.clearSearch()}
            >
              <X size={14} />
            </button>
          ) : (
            <kbd className="search-kbd">Ctrl K</kbd>
          )}
        </div>
        <button
          type="button"
          className="btn btn-secondary topbar-btn"
          onClick={ctx.openImport}
          title="Import local music"
          data-testid="topbar-import"
        >
          <FolderOpen size={16} />
          <span>Import</span>
        </button>
        {ctx.capabilities.youtube !== false ? (
          <button
            type="button"
            className="btn btn-primary topbar-btn"
            onClick={ctx.openYouTube}
            title="Add from YouTube"
            data-testid="topbar-youtube"
          >
            <ArrowDownToLine size={16} />
            <span>YouTube</span>
          </button>
        ) : null}
      </div>
    </header>
  );
}
