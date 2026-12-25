import { BookOpen, Clock, Folder, Library } from 'lucide-react';
import type { FolderGroupSummary } from '../../lib/pagination';

export type BookshelfFilterView = 'all' | 'recent' | 'folder';

export interface FolderSidebarProps {
  activeView: BookshelfFilterView;
  activeFolder: string | null;
  totalCount: number;
  recentCount: number;
  folderGroups: FolderGroupSummary[];
  onSelectView: (view: BookshelfFilterView, folderGroup?: string) => void;
}

export function FolderSidebar({
  activeView,
  activeFolder,
  totalCount,
  recentCount,
  folderGroups,
  onSelectView,
}: FolderSidebarProps) {
  return (
    <aside className="w-60 shrink-0 border-r border-[#E2D9C8] bg-[#F2ECE1]/85 backdrop-blur-md flex flex-col select-none">
      <div className="px-5 pt-6 pb-4">
        <div className="flex items-center gap-2.5 text-[#2C241E]">
          <div className="w-8 h-8 rounded-lg bg-[#9A6324] text-[#FFFBF5] flex items-center justify-center shadow-sm">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-wide leading-tight">紙間書齋</p>
            <p className="text-[11px] text-[#7D7164] tracking-wider">NOVEL READER</p>
          </div>
        </div>
      </div>

      <nav aria-label="書架分類" className="flex-1 overflow-y-auto px-3 pb-6 space-y-5">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onSelectView('all')}
            aria-current={activeView === 'all' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-all ${
              activeView === 'all'
                ? 'bg-[#FFFDF8] text-[#8B531B] shadow-[0_2px_8px_-2px_rgba(92,62,28,0.16)] ring-1 ring-[#E2D4BE]'
                : 'text-[#554B41] hover:bg-[#EAE2D3]/70 hover:text-[#2C241E]'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Library className="w-4 h-4 shrink-0" />
              <span>全部書籍</span>
            </span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full ${
                activeView === 'all'
                  ? 'bg-[#F3E7D5] text-[#8B531B]'
                  : 'bg-[#E6DEC9]/70 text-[#7A6E61]'
              }`}
            >
              {totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('recent')}
            aria-current={activeView === 'recent' ? 'page' : undefined}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-all ${
              activeView === 'recent'
                ? 'bg-[#FFFDF8] text-[#8B531B] shadow-[0_2px_8px_-2px_rgba(92,62,28,0.16)] ring-1 ring-[#E2D4BE]'
                : 'text-[#554B41] hover:bg-[#EAE2D3]/70 hover:text-[#2C241E]'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Clock className="w-4 h-4 shrink-0" />
              <span>最近閱讀</span>
            </span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full ${
                activeView === 'recent'
                  ? 'bg-[#F3E7D5] text-[#8B531B]'
                  : 'bg-[#E6DEC9]/70 text-[#7A6E61]'
              }`}
            >
              {recentCount}
            </span>
          </button>
        </div>

        <div>
          <div className="px-3 mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8C7E6E]">
              資料夾分類
            </span>
            <span className="text-[11px] text-[#A29485]">{folderGroups.length}</span>
          </div>

          {folderGroups.length === 0 ? (
            <p className="px-3 py-2 text-xs text-[#9B8E7F]">尚無資料夾分類</p>
          ) : (
            <ul className="space-y-1">
              {folderGroups.map((group) => {
                const isActive = activeView === 'folder' && activeFolder === group.name;
                return (
                  <li key={group.name}>
                    <button
                      type="button"
                      onClick={() => onSelectView('folder', group.name)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-all ${
                        isActive
                          ? 'bg-[#FFFDF8] text-[#8B531B] font-medium shadow-[0_2px_8px_-2px_rgba(92,62,28,0.16)] ring-1 ring-[#E2D4BE]'
                          : 'text-[#554B41] hover:bg-[#EAE2D3]/70 hover:text-[#2C241E]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Folder className="w-4 h-4 shrink-0 text-[#9A7B56]" />
                        <span className="truncate">{group.name}</span>
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full shrink-0 ml-2 ${
                          isActive
                            ? 'bg-[#F3E7D5] text-[#8B531B]'
                            : 'bg-[#E6DEC9]/70 text-[#7A6E61]'
                        }`}
                      >
                        {group.count}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </nav>
    </aside>
  );
}
