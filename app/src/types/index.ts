export type Category = 'Dizgi' | 'Anatomi' | 'Yazı tasarımı' | 'Noktalama işareti' | 'Genel';

export type ViewId = 'discover' | 'collection' | 'progress';
export type DeckMode = 'explore' | 'study';
export type CustomDeckFilter = 'saved' | 'repeat' | 'known';
export type SelfStatus = 'none' | 'know' | 'repeat';

export interface KerningInteraction {
  type: 'kerning';
  min: number;
  max: number;
  initial: number;
  step?: number;
  pairIndex?: number;
  sampleNote?: string;
}

export interface TrackingInteraction {
  type: 'tracking';
  min: number;
  max: number;
  initial: number;
  step?: number;
}

export interface LeadingInteraction {
  type: 'leading';
  min: number;
  max: number;
  initial: number;
  step?: number;
  lines?: string[];
}

export interface VariableInteraction {
  type: 'variable';
  axis: 'wght';
  min: number;
  max: number;
  initial: number;
  step?: number;
}

export interface MetricsInteraction {
  type: 'metrics';
  word?: string;
}

export interface AnatomyHotspot {
  id: string;
  label: string;
  description: string;
  /** SVG viewBox (0 0 260 220) koordinatları */
  cx: number;
  cy: number;
  r: number;
}

export interface AnatomyInteraction {
  type: 'anatomy';
  glyph: string;
  hotspots: AnatomyHotspot[];
}

export interface AlignmentInteraction {
  type: 'alignment';
  paragraph: string;
}

export type StaticSpecimenVariant =
  | 'default'
  | 'grid'
  | 'serif'
  | 'serif-italic'
  | 'slab'
  | 'didone'
  | 'blackletter'
  | 'single-storey'
  | 'script'
  | 'faux-italic'
  | 'backslant'
  | 'ligature'
  | 'swash'
  | 'small-caps'
  | 'oldstyle-nums'
  | 'contrast'
  | 'stress'
  | 'axis'
  | 'reverse-stress'
  | 'bracket'
  | 'ink-trap'
  | 'flare'
  | 'grade'
  | 'condensed-wide'
  | 'optical-size'
  | 'overshoot'
  | 'metric-xline'
  | 'metric-capline'
  | 'metric-capheight'
  | 'metric-ascender'
  | 'metric-descender'
  | 'movable-type'
  | 'word-spacing'
  | 'spacing'
  | 'point'
  | 'type-family'
  | 'type-specimen'
  | 'dash';

export interface StaticInteraction {
  type: 'static';
  variant?: StaticSpecimenVariant;
}

export type InteractionConfig =
  | KerningInteraction
  | TrackingInteraction
  | LeadingInteraction
  | VariableInteraction
  | MetricsInteraction
  | AnatomyInteraction
  | AlignmentInteraction
  | StaticInteraction;

export interface Term {
  id: string;
  name: string;
  en: string;
  category: Category;
  card: string;
  maskedCard?: string;
  definition: string;
  note: string;
  sample: string;
  svgSpecimen?: string;
  studySvgSpecimen?: string;
  interaction: InteractionConfig;
  related: string[];
}

export interface TermDatasetMeta {
  isDemo: boolean;
  version: string;
  title: string;
  sourceNote?: string;
}

export interface TermDataset {
  meta: TermDatasetMeta;
  terms: Term[];
}

export interface ConceptOption {
  id: string;
  label: string;
}

export interface ConceptQuestion {
  id: string;
  kind: 'concept';
  termId: string;
  prompt: string;
  /** İsteğe bağlı soru görseli (public/ altından göreli yol, ör. "quiz/ttt-soru-slab-serif.svg") */
  image?: string;
  /** İçe aktarma sırasında otomatik üretilen soru */
  isGenerated?: boolean;
  options: ConceptOption[];
  correctOptionId: string;
  explanation: string;
}

export type VisualVariantKind =
  | 'kerning-av'
  | 'tracking-all'
  | 'leading-tight'
  | 'leading-open'
  | 'weight-light'
  | 'weight-heavy'
  | 'align-left'
  | 'align-justify'
  | 'baseline-on'
  | 'xheight-on'
  | 'ascender-mark'
  | 'descender-mark'
  | 'em-dash'
  | 'hyphen-dash';

export interface VisualOption {
  id: string;
  variant: VisualVariantKind;
  /** İsteğe bağlı özel metin/harf (ör. "b" vs "p") */
  text?: string;
  /** İsteğe bağlı değerler (ör. kerning/tracking px veya leading oranı) */
  kerningPx?: number;
  trackingPx?: number;
  leading?: number;
  weight?: number;
  textAlign?: 'left' | 'justify' | 'center' | 'right';
}

export interface VisualQuestion {
  id: string;
  kind: 'visual';
  termId: string;
  prompt: string;
  referenceText: string;
  referenceLines?: string[];
  hideReference?: boolean;
  options: [VisualOption, VisualOption];
  correctOptionId: string;
  explanation: string;
  /** Yanıt sonrasında örnek üzerinde vurgulanacak fark açıklaması */
  highlightLabel: string;
  highlightType: 'pair-gap' | 'all-gaps' | 'line-height' | 'weight' | 'alignment' | 'metrics' | 'dash';
}

export type QuizQuestion = ConceptQuestion | VisualQuestion;

export interface QuestionPool {
  concept: ConceptQuestion[];
  visual: VisualQuestion[];
}

export interface TermProgress {
  termId: string;
  saved: boolean;
  selfStatus: SelfStatus;
  seen: boolean;
  discoveryXpAwarded: boolean;
  verifiedCorrectCount: number;
  verifiedWrongCount: number;
  isVerifiedMastered: boolean;
  /** 0 = öğrenilmedi/başa alındı, 1..5 = [1, 3, 7, 14, 30] gün */
  srsStage: number;
  lastReviewedDate?: string;
  nextReviewDate?: string;
  updatedAt: number;
}

export interface AppStats {
  xp: number;
  dailyEvaluatedByDate: Record<string, string[]>;
  quizAnsweredCount: number;
  quizCorrectCount: number;
}

export interface ActiveQuizItem {
  question: QuizQuestion;
  selectedOptionId?: string;
  isCorrect?: boolean;
}

export interface ActiveQuizState {
  id: string;
  items: ActiveQuizItem[];
  currentIndex: number;
  completed: boolean;
  skipped: boolean;
  createdAt: number;
  /** Tüm uygun sorular kullanıldığı için usedQuestionIds sıfırlandıysa true */
  usedQuestionIdsReset?: boolean;
}

export interface UndoSnapshot {
  termId: string;
  deckIndex: number;
  previousTermId: string | null;
  previousProgress: TermProgress;
  xpDelta: number;
  dateKey: string;
  addedToDaily: boolean;
  previousRoundEvaluatedIds: string[];
  previousDeckCompletedMessage: string | null;
  previousReturnToMainDeck?: MainDeckBookmark | null;
  action: 'know' | 'repeat';
}

export interface MainDeckBookmark {
  deckIds: string[];
  termId: string;
  deckIndex: number;
  mode?: DeckMode;
  roundEvaluatedIds?: string[];
}

export interface SessionState {
  currentDeckIds: string[];
  deckIndex: number;
  currentTermId?: string | null;
  deckCompletedMessage?: string | null;
  customDeckFilter: CustomDeckFilter | null;
  savedMainDeck?: MainDeckBookmark | null;
  returnToMainDeck?: MainDeckBookmark | null;
  mode: DeckMode;
  roundEvaluatedIds: string[];
  usedQuestionIds: string[];
  activeQuiz: ActiveQuizState | null;
  lastSessionDate: string;
  /** Ana destenin en son sıralandığı gün (eski kayıtlarda tanımsızsa lastSessionDate kullanılır) */
  deckOrderDate?: string;
  sessionInitialized: boolean;
  swipeHintSeen?: boolean;
  /** Son keşifle açılan bir mini test varsa tebrik ekranı testten sonraya kalır. */
  discoveryCelebration?: 'pending' | 'seen';
}

export interface ContentValidationReport {
  duplicateTermIds: string[];
  brokenRelatedLinks: Array<{ termId: string; targetId: string }>;
  invalidQuestions: Array<{ questionId: string; reason: string }>;
}

export interface ValidatedContent {
  meta: TermDatasetMeta;
  terms: Term[];
  termsById: Record<string, Term>;
  questions: QuestionPool;
  report: ContentValidationReport;
}
