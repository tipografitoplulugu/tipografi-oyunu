import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { CustomDeckFilter, Term, TermProgress } from '../types';
import { categoryColor } from '../utils/colors';
import { isCardDue } from '../utils/srs';
import { IconSave } from './Icons';

interface CollectionViewProps {
  terms: Term[];
  progressMap: Record<string, TermProgress>;
  todayKey: string;
  onStartDeck: (filter: CustomDeckFilter) => void;
  onOpenDetail: (termId: string) => void;
  onToggleSave: (termId: string) => void;
}

const TABS: Array<{ id: CustomDeckFilter; label: string; emptyText: string }> = [
  {
    id: 'saved',
    label: 'Kaydettiklerim',
    emptyText: 'Kart üzerindeki yer imi simgesiyle beğendiğin terimleri bu listeye ekleyebilirsin.',
  },
  {
    id: 'repeat',
    label: 'Tekrar edeceklerim',
    emptyText: 'Sola kaydırdığın, testte yanlış yanıtladığın veya zamanı gelen terimler burada toplanır.',
  },
  {
    id: 'known',
    label: 'Bildiklerim',
    emptyText: 'Sağa kaydırarak “Biliyorum” dediğin terimler burada listelenir.',
  },
];

export function CollectionView({
  terms,
  progressMap,
  todayKey,
  onStartDeck,
  onOpenDetail,
  onToggleSave,
}: CollectionViewProps) {
  const [tab, setTab] = useState<CustomDeckFilter>('saved');
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const count = TABS.length;
    let next: number;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % count; break;
      case 'ArrowLeft': next = (index + count - 1) % count; break;
      case 'Home': next = 0; break;
      case 'End': next = count - 1; break;
      default: return;
    }
    event.preventDefault();
    setTab(TABS[next].id);
    tabButtons.current[next]?.focus();
  }

  const lists = useMemo(() => {
    return {
      saved: terms.filter((t) => Boolean(progressMap[t.id]?.saved)),
      repeat: terms.filter((t) => {
        const p = progressMap[t.id];
        return p?.selfStatus === 'repeat' || isCardDue(p, todayKey);
      }),
      known: terms.filter((t) => progressMap[t.id]?.selfStatus === 'know'),
    };
  }, [terms, progressMap, todayKey]);

  const activeItems = lists[tab];
  const activeTabMeta = TABS.find((t) => t.id === tab)!;

  return (
    <section className="view" aria-label="Destem">
      <div className="view-heading">
        <div className="eyebrow">
          <span className="live-dot" />
          Kişisel çalışma listelerin
        </div>
        <h1>Destem</h1>
        <p>Yer imi değerlendirmeden bağımsızdır. İstediğin listeyi Hatırla modunda çalış.</p>
      </div>

      <div className="filter-row" role="tablist" aria-label="Liste seçimi">
        {TABS.map((item, index) => (
          <button
            key={item.id}
            ref={(el) => { tabButtons.current[index] = el; }}
            id={`collection-tab-${item.id}`}
            type="button"
            role="tab"
            tabIndex={tab === item.id ? 0 : -1}
            aria-controls="collection-panel"
            aria-selected={tab === item.id}
            onKeyDown={(event) => handleTabKey(event, index)}
            className={`chip ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
            <span>{lists[item.id].length}</span>
          </button>
        ))}
      </div>

      <div className="collection-toolbar">
        <span>{activeItems.length} terim</span>
        <button
          type="button"
          className="button-dark-sm"
          disabled={activeItems.length === 0}
          onClick={() => onStartDeck(tab)}
        >
          Bu desteyle çalış
        </button>
      </div>

      <div
        className="term-list"
        id="collection-panel"
        role="tabpanel"
        aria-labelledby={`collection-tab-${tab}`}
        tabIndex={activeItems.length === 0 ? 0 : undefined}
      >
        {activeItems.length === 0 ? (
          <div className="empty-state">
            <h2>{activeTabMeta.label} boş</h2>
            <p>{activeTabMeta.emptyText}</p>
          </div>
        ) : (
          activeItems.map((term) => {
            const p = progressMap[term.id];
            const saved = Boolean(p?.saved);
            return (
              <article key={term.id} className="term-tile">
                <button
                  type="button"
                  className="tile-main"
                  onClick={() => onOpenDetail(term.id)}
                >
                  <div className="tile-top">
                    <span
                      className="tile-sample"
                      style={{ background: categoryColor(term.category) }}
                      aria-hidden="true"
                    >
                      {Array.from(term.sample).slice(0, 2).join('')}
                    </span>
                    <div>
                      <div className="tile-name">{term.name}</div>
                      <span className="tile-en" lang="en">{term.en}</span>
                    </div>
                  </div>
                  <p className="tile-definition">{term.card}</p>
                </button>
                <div className="tile-bottom">
                  <span>
                    {p?.isVerifiedMastered ? 'Testle doğrulandı' : term.category}
                  </span>
                  <div className="tile-bottom-actions">
                    <button
                      type="button"
                      className={`tile-action-btn ${saved ? 'saved' : ''}`}
                      aria-label={saved ? 'Kayıtlardan çıkar' : 'Desteme kaydet'}
                      aria-pressed={saved}
                      onClick={() => onToggleSave(term.id)}
                    >
                      <IconSave />
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
