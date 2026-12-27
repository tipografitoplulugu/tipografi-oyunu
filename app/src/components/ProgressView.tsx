import { useCallback, useRef, useState } from 'react';
import { DAILY_GOAL } from '../state/useAppState';
import type { AppStats } from '../types';
import { IconShare } from './Icons';
import { ResetProgressDialog } from './ResetProgressDialog';

interface ProgressViewProps {
  totalTerms: number;
  todayEvaluatedCount: number;
  evaluatedUniqueCount: number;
  knownCount: number;
  verifiedCount: number;
  dueCount: number;
  repeatCount: number;
  savedCount: number;
  quizAccuracy: number | null;
  stats: AppStats;
  onShare: () => void;
  onResetProgress: (clearBookmarks: boolean) => Promise<boolean>;
}

export function ProgressView({
  totalTerms,
  todayEvaluatedCount,
  evaluatedUniqueCount,
  knownCount,
  verifiedCount,
  dueCount,
  repeatCount,
  savedCount,
  quizAccuracy,
  stats,
  onShare,
  onResetProgress,
}: ProgressViewProps) {
  const goalRatio = Math.min((todayEvaluatedCount / DAILY_GOAL) * 100, 100);
  const [resetOpen, setResetOpen] = useState(false);
  const resetTriggerRef = useRef<HTMLButtonElement | null>(null);

  const handleCloseReset = useCallback(() => {
    setResetOpen(false);
  }, []);

  const handleAfterCloseReset = useCallback(() => {
    resetTriggerRef.current?.focus();
  }, []);

  return (
    <section className="view" aria-label="Çetele">
      <div className="view-heading">
        <div className="eyebrow progress-summary">
          <span className="live-dot" />
          öğrenme özeti
        </div>
        <div className="progress-title">
          <h1>Çetele</h1>
          <button type="button" className="share-trigger" aria-haspopup="dialog" onClick={onShare}>
            <IconShare />
            Çetelemi paylaş
          </button>
        </div>
        <p>Kendi beyanın olan “Biliyorum” ile testte doğrulanan bilgi ayrı tutulur.</p>
      </div>

      <div className="daily-goal-card">
        <div className="daily-goal-top">
          <strong>
            {todayEvaluatedCount} / {DAILY_GOAL}
          </strong>
          <span>Günlük hedef</span>
        </div>
        <div className="progress-track" aria-hidden="true">
          <span style={{ width: `${goalRatio}%` }} />
        </div>
        <p className="daily-goal-note">
          {todayEvaluatedCount >= DAILY_GOAL
            ? 'Bugünkü beş farklı terim hedefini tamamladın.'
            : `Bugün ${DAILY_GOAL - todayEvaluatedCount} farklı terim daha değerlendir.`}
        </p>
      </div>

      <div className="stats-grid">
        <div className="stat-card stat-card-wide">
          <strong>{evaluatedUniqueCount} / {totalTerms}</strong>
          <span>Çentik: Keşfettiğin terim</span>
        </div>
        <div className="stat-card">
          <strong>{quizAccuracy === null ? '—' : `%${quizAccuracy}`}</strong>
          <span>Test doğruluğu ({stats.quizCorrectCount}/{stats.quizAnsweredCount})</span>
        </div>
        <div className="stat-card">
          <strong>{dueCount}</strong>
          <span>Zamanı gelen tekrar</span>
        </div>
      </div>

      <div className="info-panel">
        <h2>Bilgi ayrımı</h2>
        <div className="info-row">
          <span>“Biliyorum” beyanın</span>
          <strong>{knownCount}</strong>
        </div>
        <div className="info-row">
          <span>Testle doğrulanan</span>
          <strong>{verifiedCount}</strong>
        </div>
        <div className="info-row">
          <span>Tekrar listesinde</span>
          <strong>{repeatCount}</strong>
        </div>
        <div className="info-row">
          <span>Kaydedilen (yer imi)</span>
          <strong>{savedCount}</strong>
        </div>
      </div>

      <p className="storage-note">
        Tüm ilerlemen cihazındaki IndexedDB içinde çevrimdışı saklanır. Tekrar aralıkları
        1, 3, 7, 14 ve 30 gün olarak yerel saatle hesaplanır; yanlış yanıtta başa döner.
      </p>

      <button
        ref={resetTriggerRef}
        type="button"
        className="reset-trigger-btn"
        onClick={() => setResetOpen(true)}
      >
        İlerlemeyi sıfırla
      </button>

      <ResetProgressDialog
        open={resetOpen}
        onClose={handleCloseReset}
        onAfterClose={handleAfterCloseReset}
        onConfirm={onResetProgress}
      />
    </section>
  );
}
