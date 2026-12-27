import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createResultCard } from '../utils/resultCard';
import { formatResult, GAME_URL, type ResultScore } from '../utils/shareResult';
import { IconClose, IconDownload, IconLink, IconShare } from './Icons';

interface ShareResultDialogProps {
  score: ResultScore;
  celebrate: boolean;
  onClose: () => void;
}

export function ShareResultDialog({ score, celebrate, onClose }: ShareResultDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const manualCopy = useRef<HTMLTextAreaElement>(null);
  // Açılış anındaki çetele ile kart ve metin her zaman aynı sonucu taşır.
  const [result] = useState(() => formatResult(score));
  const [card, setCard] = useState<{ file: File; url: string } | null>(null);
  const [cardFailed, setCardFailed] = useState(false);
  const [copyManually, setCopyManually] = useState(false);
  const [message, setMessage] = useState('');
  const [sharing, setSharing] = useState(false);
  const canShare = typeof navigator.share === 'function';

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    // Paylaş düğmesine dokunulduğunda dosya hazır olmalı (kullanıcı etkinleştirmesi).
    let cancelled = false;
    let url: string | undefined;
    createResultCard(result).then((file) => {
      if (cancelled) return;
      url = URL.createObjectURL(file);
      setCard({ file, url });
    }).catch(() => {
      if (!cancelled) setCardFailed(true);
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [result]);

  useEffect(() => {
    if (copyManually) manualCopy.current?.select();
  }, [copyManually]);

  async function share() {
    setSharing(true);
    setMessage('');
    try {
      const data: ShareData = { title: result.title, text: result.text, url: GAME_URL };
      if (card && navigator.canShare?.({ files: [card.file] })) data.files = [card.file];
      await navigator.share(data);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setMessage('Paylaşım açılamadı. Sonucunu kopyalayabilirsin.');
      }
    } finally {
      setSharing(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(result.clipboard);
      setCopyManually(false);
      setMessage('Sonucun ve oyun bağlantısı kopyalandı.');
    } catch {
      setCopyManually(true);
      setMessage('Aşağıdaki metni seçip kopyalayabilirsin.');
      manualCopy.current?.select();
    }
  }

  return (
    <dialog
      className="share-dialog"
      ref={dialog}
      aria-labelledby="share-title"
      aria-describedby="share-summary"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="share-heading">
        <div>
          <h2 id="share-title">{celebrate ? 'Tebrikler!' : 'Çetelemi paylaş'}</h2>
          <p id="share-summary">
            {celebrate ? `${score.total} terimin tamamını keşfettin.` : 'Sonucunu arkadaşlarınla paylaş.'}
          </p>
        </div>
        <button type="button" className="share-close" aria-label="Kapat" onClick={onClose}>
          <IconClose />
        </button>
      </div>

      <div className="share-preview">
        {card ? (
          <img src={card.url} alt={result.text} />
        ) : cardFailed ? (
          <p>{result.text}</p>
        ) : (
          <p role="status">Görsel hazırlanıyor…</p>
        )}
      </div>

      <div className="share-actions">
        {canShare && (
          <button className="btn-primary" type="button" disabled={sharing || (!card && !cardFailed)} onClick={share}>
            <IconShare /> Paylaş
          </button>
        )}
        {cardFailed ? (
          <p role="status">Görsel hazırlanamadı. Sonucunu metin olarak paylaşabilirsin.</p>
        ) : (
          <a
            className={canShare ? 'btn-secondary' : 'btn-primary'}
            href={card?.url}
            download={card?.file.name}
            role="button"
            aria-disabled={!card}
            onKeyDown={(event) => {
              if (event.key === ' ') {
                event.preventDefault();
                event.currentTarget.click();
              }
            }}
          >
            <IconDownload /> Görseli kaydet
          </a>
        )}
        <button className="btn-secondary" type="button" onClick={copy}>
          <IconLink /> Bağlantıyı kopyala
        </button>
        <p role="status">{message || 'Bağlantıyla birlikte sonucun da kopyalanır.'}</p>
        {copyManually && (
          <textarea ref={manualCopy} aria-label="Sonuç ve oyun bağlantısı" value={result.clipboard} readOnly rows={5} />
        )}
        {celebrate && (
          <button type="button" className="share-return" onClick={onClose}>Desteye dön</button>
        )}
      </div>
    </dialog>
  );
}
