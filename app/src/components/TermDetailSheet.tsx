import { useEffect, useRef } from 'react';
import type { Term, TermProgress } from '../types';
import { categoryColor } from '../utils/colors';
import { hasDistinctNote } from '../utils/termText';
import { DefinitionText } from './DefinitionText';
import { IconArrowUpRight, IconClose, IconSave } from './Icons';
import { getDetailSampleClass } from './specimens/TypographicSpecimen';

interface TermDetailSheetProps {
  term: Term | null;
  allTermsById: Record<string, Term>;
  progress: TermProgress | undefined;
  onClose: () => void;
  onToggleSave: (termId: string) => void;
  onOpenTermInDeck: (termId: string) => void;
  onOpenDetail: (termId: string) => void;
}

export function TermDetailSheet({
  term,
  allTermsById,
  progress,
  onClose,
  onToggleSave,
  onOpenTermInDeck,
  onOpenDetail,
}: TermDetailSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (term) {
      if (!dialog.open) {
        dialog.showModal();
      }
      dialog.scrollTop = 0;
    } else if (dialog.open) {
      dialog.close();
    }
  }, [term]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && term?.id) {
      dialog.scrollTop = 0;
    }
  }, [term?.id]);

  return (
    <dialog
      ref={dialogRef}
      className="detail-sheet"
      aria-label={term ? `${term.name} ayrıntıları` : 'Terim ayrıntıları'}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <span className="sheet-handle" aria-hidden="true" />
      <button
        type="button"
        className="sheet-close"
        aria-label="Paneli kapat"
        onClick={onClose}
      >
        <span className="sheet-close-inner">
          <IconClose />
        </span>
      </button>

      {term && (
        <>
          <span className="category-tag">{term.category}</span>
          <h2>{term.name}</h2>
          <p className="detail-en" lang="en">{term.en}</p>

          <div
            className={`detail-sample-box ${
              term.interaction.type === 'static'
                ? getDetailSampleClass(term.interaction.variant)
                : ''
            }`}
            style={{ background: categoryColor(term.category) }}
            aria-hidden="true"
          >
            {term.svgSpecimen ? (
              <img
                className="detail-sample-svg"
                src={`${import.meta.env.BASE_URL}${term.svgSpecimen}`}
                alt=""
                draggable={false}
              />
            ) : (
              term.sample
            )}
          </div>

          <p className="detail-text"><DefinitionText text={term.definition} /></p>

          {hasDistinctNote(term) && (
            <div className="detail-note-box">
              <span>Aklında kalsın</span>
              <p><DefinitionText text={term.note} /></p>
            </div>
          )}

          {term.related.length > 0 && (
            <>
              <div className="eyebrow" style={{ marginTop: 18 }}>
                İlişkili terimler
              </div>
              <div className="detail-related">
                {term.related.map((id) => {
                  const rel = allTermsById[id];
                  if (!rel) return null;
                  return (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onOpenDetail(rel.id)}
                    >
                      {rel.name} ↗
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="detail-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => onOpenTermInDeck(term.id)}
            >
              Kartta aç
            </button>
            <button
              type="button"
              className={`detail-save-btn ${progress?.saved ? 'saved' : ''}`}
              aria-pressed={Boolean(progress?.saved)}
              onClick={() => onToggleSave(term.id)}
            >
              <IconSave />
              {progress?.saved ? 'Kayıtlı' : 'Kaydet'}
            </button>
          </div>

          <a
            className="detail-external-link"
            href="https://tipografitoplulugu.github.io/sozluk/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>Tipografi Sözlüğü sitesinde incele</span>
            <IconArrowUpRight />
          </a>
        </>
      )}
    </dialog>
  );
}
