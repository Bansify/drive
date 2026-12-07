/** Design FAB — extended pill, bottom-right (apps/drive/my-drive). */
export function UploadFab({ onUpload, label = "Upload" }: { onUpload: () => void; label?: string }) {
  return (
    <div className="fixed bottom-6 right-4 sm:right-6 z-30 pointer-events-none">
      <button
        type="button"
        onClick={onUpload}
        className="pointer-events-auto bd-pill bd-pill-cyan bd-focus shadow-2xl px-6 py-4"
        aria-label={label}
      >
        <span className="material-symbols-outlined icon-md">upload</span>
        <span className="bd-font-headline text-[14px] font-semibold tracking-[0.1px]">{label}</span>
      </button>
    </div>
  );
}
