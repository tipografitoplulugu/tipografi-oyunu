import { useEffect, useRef, useState } from 'react';

interface ResetProgressDialogProps {
  open: boolean;
  onClose: () => void;
  onAfterClose: () => void;
  onConfirm: (clearBookmarks: boolean) => Promise<boolean>;
}

export function ResetProgressDialog({
  open,
  onClose,
  onAfterClose,
  onConfirm,
}: ResetProgressDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  const [clearBookmarks, setClearBookmarks] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setClearBookmarks(false);
      setIsResetting(false);
      setErrorMessage(null);
      if (!dialog.open) {
        dialog.showModal();
      }
      cancelBtnRef.current?.focus();
    } else if (wasOpenRef.current) {
      if (dialog.open) {
        dialog.close();
      }
      onAfterClose();
    }

    wasOpenRef.current = open;
  }, [open, onAfterClose]);

  const handleConfirm = async () => {
    if (isResetting) return;
    setIsResetting(true);
    setErrorMessage(null);
    const ok = await onConfirm(clearBookmarks);
    if (!ok) {
      setIsResetting(false);
      setErrorMessage('İlerleme sıfırlanamadı. Tarayıcı depolama alanına erişilemiyor.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="reset-sheet"
      aria-labelledby="reset-dialog-title"
      aria-describedby="reset-dialog-desc"
      onCancel={(e) => {
        e.preventDefault();
        if (!isResetting) {
          onClose();
        }
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !isResetting) {
          onClose();
        }
      }}
    >
      <span className="sheet-handle" aria-hidden="true" />
      <h2 id="reset-dialog-title">İlerlemeyi sıfırla</h2>
      <p id="reset-dialog-desc" className="reset-dialog-desc">
        Çentiklerin, tekrar takvimin, test sonuçların ve günlük hedefin silinecek.
        Bu işlem geri alınamaz.
      </p>

      <label className="reset-checkbox">
        <input
          type="checkbox"
          checked={clearBookmarks}
          disabled={isResetting}
          onChange={(e) => setClearBookmarks(e.target.checked)}
        />
        <span>Yer imlerimi de sil</span>
      </label>

      {errorMessage && (
        <p className="reset-dialog-error" role="alert">
          {errorMessage}
        </p>
      )}

      <div className="reset-dialog-actions">
        <button
          ref={cancelBtnRef}
          type="button"
          className="reset-cancel-btn"
          disabled={isResetting}
          onClick={onClose}
        >
          Vazgeç
        </button>
        <button
          type="button"
          className="reset-confirm-btn"
          disabled={isResetting}
          onClick={() => void handleConfirm()}
        >
          {isResetting ? 'Sıfırlanıyor…' : 'Sıfırla'}
        </button>
      </div>
    </dialog>
  );
}
