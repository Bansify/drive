import { useState } from "react";
import { Modal } from "../ui/Modal";
import type { TopicFolder } from "../../types";

const FOLDER_COLORS = [
  { id: "", label: "Default", swatch: "bg-[var(--bansify-surface-container-high)]" },
  { id: "blue", label: "Sky", swatch: "bg-sky-500" },
  { id: "violet", label: "Violet", swatch: "bg-violet-500" },
  { id: "emerald", label: "Emerald", swatch: "bg-emerald-500" },
  { id: "amber", label: "Amber", swatch: "bg-amber-500" },
  { id: "rose", label: "Rose", swatch: "bg-rose-500" },
  { id: "teal", label: "Teal", swatch: "bg-teal-500" },
];

const FOLDER_ICONS = [
  "folder",
  "work",
  "photo_library",
  "movie",
  "music_note",
  "description",
  "archive",
  "lock",
  "code",
  "favorite",
];

interface FolderCustomizeModalProps {
  folder: TopicFolder | null;
  onClose: () => void;
  onSave: (topicId: number, colorTag?: string, iconName?: string) => void;
}

export function FolderCustomizeModal({
  folder,
  onClose,
  onSave,
}: FolderCustomizeModalProps) {
  const [colorTag, setColorTag] = useState(folder?.colorTag || "");
  const [iconName, setIconName] = useState(folder?.iconName || "folder");
  const [prevFolderId, setPrevFolderId] = useState<number | null>(folder?.id ?? null);

  if ((folder?.id ?? null) !== prevFolderId) {
    setPrevFolderId(folder?.id ?? null);
    setColorTag(folder?.colorTag || "");
    setIconName(folder?.iconName || "folder");
  }

  if (!folder) return null;

  return (
    <Modal open={true} onClose={onClose} title={`Customize "${folder.title}"`} size="sm">
      <div className="space-y-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--bansify-on-surface-variant)] mb-2.5">
            Color Tag
          </p>
          <div className="flex flex-wrap gap-2">
            {FOLDER_COLORS.map((c) => (
              <button
                key={c.id || "default"}
                type="button"
                onClick={() => setColorTag(c.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-all ${
                  colorTag === c.id
                    ? "border-[var(--bansify-primary)] bg-[var(--bansify-primary)]/10 text-[var(--bansify-on-surface)]"
                    : "border-[var(--bansify-outline-variant)]/40 text-[var(--bansify-on-surface-variant)] hover:bg-[var(--bansify-surface-container-high)]"
                }`}
              >
                <span className={`w-3 h-3 rounded-full ${c.swatch} border border-black/10`} />
                <span>{c.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--bansify-on-surface-variant)] mb-2.5">
            Icon
          </p>
          <div className="grid grid-cols-5 gap-2">
            {FOLDER_ICONS.map((icon) => (
              <button
                key={icon}
                type="button"
                onClick={() => setIconName(icon)}
                title={icon}
                className={`h-10 rounded-xl flex items-center justify-center border cursor-pointer transition-all ${
                  iconName === icon
                    ? "border-[var(--bansify-primary)] bg-[var(--bansify-primary)]/15 text-[var(--bansify-primary)]"
                    : "border-[var(--bansify-outline-variant)]/30 bg-[var(--bansify-surface-container)] text-[var(--bansify-on-surface-variant)] hover:bg-[var(--bansify-surface-container-high)]"
                }`}
              >
                <span className="material-symbols-outlined icon-md">{icon}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-xs font-medium text-[var(--bansify-on-surface)] hover:bg-[var(--bansify-surface-container-high)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(folder.id, colorTag || undefined, iconName || undefined);
              onClose();
            }}
            className="px-5 py-2 rounded-full bg-[var(--bansify-primary)] text-[var(--bansify-on-primary)] text-xs font-semibold cursor-pointer hover:brightness-95"
          >
            Save Style
          </button>
        </div>
      </div>
    </Modal>
  );
}
