import { Component, EventEmitter, HostListener, Input, OnChanges, OnDestroy, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { EXAM_MINUTES, ExamPaper, ExamQuestion, ExamService, MONDAI_INFO } from '../../../core/services/exam.service';
import { QuizHistory, QuizHistoryDetail, QuizProgress, QuizProgressResult, QuizService } from '../../../core/services/quiz.service';
import { RubySegment } from '../../../core/services/grammar.service';
import { UserService } from '../../../core/services/user.service';
import { TtsService } from '../../../core/services/tts.service';
import { FuriganaService } from '../../../core/services/furigana.service';
import { RubyTextComponent } from '../../../shared/ruby-text/ruby-text.component';

type ExamView = 'list' | 'playing' | 'result';
type ExamMode = 'practice' | 'exam';

@Component({
  selector: 'app-exam-practice',
  standalone: true,
  imports: [CommonModule, FormsModule, RubyTextComponent],
  templateUrl: './exam-practice.component.html'
})
export class ExamPracticeComponent implements OnChanges, OnDestroy {
  private examService = inject(ExamService);
  private quizService = inject(QuizService);
  private userService = inject(UserService);
  private ttsService = inject(TtsService);
  public furigana = inject(FuriganaService);

  @Input() level = 'N3';
  // true khi đang làm bài, để trang cha ẩn thanh chọn danh mục
  @Output() sessionChange = new EventEmitter<boolean>();
  @Output() openHistory = new EventEmitter<void>();

  readonly mondaiInfo = MONDAI_INFO;
  readonly mondaiList = [1, 2, 3, 4, 5];

  view: ExamView = 'list';
  loading = true;
  papers: ExamPaper[] = [];
  progress: { [key: string]: QuizProgress } = {};

  // --- Luyện theo dạng ---
  drillMondai = 1;
  drillCount = 20;

  // --- Làm bài ---
  mode: ExamMode = 'practice';
  title = '';
  questions: ExamQuestion[] = [];
  answers: (number | null)[] = [];
  currentIndex = 0;
  revealed = false;
  secondsLeft = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private progressKey: string | null = null;           // null = luyện theo dạng / ôn câu sai: không tính kỷ lục
  private reviewSource: ExamQuestion[] | null = null;
  private lastStart: (() => void) | null = null;

  // --- Kết quả ---
  score = 0;
  expGained = 0;
  progressResult: QuizProgressResult | null = null;
  reviewWrongOnly = false;
  expandedReview: { [i: number]: boolean } = {};

  private sub?: Subscription;

  ngOnChanges() {
    this.sub?.unsubscribe();
    this.loading = true;
    this.sub = this.examService.getPapers(this.level).subscribe(papers => {
      this.papers = papers;
      this.progress = this.quizService.getProgress();
      this.loading = false;
    });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
    this.stopTimer();
    this.ttsService.stop();
  }

  // --- Danh sách đề ---
  get years(): number[] {
    return [...new Set(this.papers.map(p => p.year))];
  }

  papersOfYear(year: number): ExamPaper[] {
    return this.papers.filter(p => p.year === year);
  }

  get totalQuestions(): number {
    return this.papers.reduce((sum, p) => sum + p.questions.length, 0);
  }

  paperKey(paper: ExamPaper): string {
    return `exam|${this.level}|${paper.exam}`;
  }

  drillPoolSize(mondai: number): number {
    return this.papers.reduce((sum, p) => sum + p.questions.filter(q => q.mondai === mondai).length, 0);
  }

  // --- Bắt đầu ---
  startPaper(paper: ExamPaper, mode: ExamMode) {
    this.mode = mode;
    this.progressKey = this.paperKey(paper);
    this.reviewSource = null;
    this.lastStart = () => this.startPaper(paper, mode);
    this.begin(paper.questions, `Đề ${paper.label}${mode === 'exam' ? ' • Thi thử' : ''}`,
      mode === 'exam' ? EXAM_MINUTES * 60 : 0);
  }

  startDrill() {
    const pool = this.papers.flatMap(p => p.questions.filter(q => q.mondai === this.drillMondai));
    const picked = [...pool].sort(() => Math.random() - 0.5).slice(0, this.drillCount || pool.length);
    this.mode = 'practice';
    this.progressKey = null;
    this.reviewSource = null;
    this.lastStart = () => this.startDrill();
    this.begin(picked, `Luyện ${MONDAI_INFO[this.drillMondai].label.replace('　', ' ')} (${picked.length} câu)`, 0);
  }

  retry() {
    if (this.reviewSource) {
      this.begin(this.reviewSource, this.title, 0);
    } else {
      this.lastStart?.();
    }
  }

  retryWrong() {
    const wrong = this.questions.filter((q, i) => this.answers[i] !== q.answer);
    if (wrong.length === 0) return;
    this.mode = 'practice';
    this.progressKey = null;
    this.reviewSource = wrong;
    this.begin(wrong, `${this.title.replace(/ • (Thi thử|Ôn câu sai)$/, '')} • Ôn câu sai`, 0);
  }

  private begin(questions: ExamQuestion[], title: string, seconds: number) {
    if (questions.length === 0) return;
    this.questions = questions;
    this.answers = questions.map(() => null);
    this.currentIndex = 0;
    this.revealed = false;
    this.title = title;
    this.progressResult = null;
    this.expandedReview = {};
    this.stopTimer();
    this.secondsLeft = seconds;
    if (seconds > 0) {
      this.timer = setInterval(() => {
        this.secondsLeft--;
        if (this.secondsLeft <= 0) this.finish();
      }, 1000);
    }
    this.setView('playing');
    window.scrollTo({ top: 0 });
  }

  // --- Làm bài ---
  get current(): ExamQuestion {
    return this.questions[this.currentIndex];
  }

  get answeredCount(): number {
    return this.answers.filter(a => a !== null).length;
  }

  get timerLabel(): string {
    const m = Math.floor(this.secondsLeft / 60);
    const s = this.secondsLeft % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  isRevealed(i: number): boolean {
    return this.view === 'result' || (this.mode === 'practice' && this.revealed && i === this.currentIndex);
  }

  // 問題1: sau khi trả lời mới hiện cách đọc của phần gạch chân
  questionSegments(q: ExamQuestion, revealed: boolean): RubySegment[] {
    return revealed && q.questionRubyRevealed ? q.questionRubyRevealed : q.questionRuby;
  }

  // 問題2: furigana của cách viết đúng chính là đáp án nên chỉ hiện sau khi trả lời
  showOptionRuby(q: ExamQuestion, revealed: boolean): boolean {
    return revealed || (this.furigana.show && q.mondai !== 2);
  }

  select(index: number) {
    if (this.view !== 'playing' || index >= this.current.options.length) return;
    if (this.mode === 'practice') {
      if (this.revealed) return;
      this.answers[this.currentIndex] = index;
      this.revealed = true;
    } else {
      this.answers[this.currentIndex] = index;
    }
  }

  next() {
    if (this.mode === 'practice' && !this.revealed) return;
    if (this.currentIndex < this.questions.length - 1) {
      this.goTo(this.currentIndex + 1);
    } else if (this.mode === 'practice') {
      this.finish();
    }
  }

  prev() {
    if (this.mode === 'exam' && this.currentIndex > 0) this.goTo(this.currentIndex - 1);
  }

  goTo(index: number) {
    this.ttsService.stop();
    this.currentIndex = index;
    this.revealed = this.mode === 'practice' && this.answers[index] !== null;
  }

  submitExam() {
    const unanswered = this.questions.length - this.answeredCount;
    if (unanswered > 0 && !confirm(`Còn ${unanswered} câu chưa trả lời. Bạn vẫn muốn nộp bài?`)) return;
    this.finish();
  }

  quit() {
    if (this.answeredCount > 0 && !confirm('Thoát bài làm? Kết quả của lần này sẽ không được lưu.')) return;
    this.stopTimer();
    this.ttsService.stop();
    this.backToList();
  }

  backToList() {
    this.stopTimer();
    this.progress = this.quizService.getProgress();
    this.setView('list');
  }

  toggleFurigana() {
    this.furigana.toggle();
  }

  // Đọc câu hoàn chỉnh: 問題3 điền đáp án vào ô trống, 問題5 đọc câu dùng đúng
  speak(q: ExamQuestion) {
    const text = q.mondai === 5
      ? q.options[q.answer].text
      : q.question.replace('（　　）', q.options[q.answer].text);
    this.ttsService.stop();
    this.ttsService.speak(text, 'ja-JP');
  }

  optionState(q: ExamQuestion, qIndex: number, optIndex: number): 'idle' | 'chosen' | 'correct' | 'wrong' | 'dim' {
    const chosen = this.answers[qIndex];
    if (!this.isRevealed(qIndex)) return chosen === optIndex ? 'chosen' : 'idle';
    if (optIndex === q.answer) return 'correct';
    if (optIndex === chosen) return 'wrong';
    return 'dim';
  }

  optionClass(state: string): string {
    switch (state) {
      case 'chosen': return 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10';
      case 'correct': return 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10';
      case 'wrong': return 'border-rose-500 bg-rose-50 dark:bg-rose-500/10';
      case 'dim': return 'border-slate-200 bg-white opacity-60 dark:border-slate-800 dark:bg-slate-900';
      default: return 'border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/60 dark:hover:bg-indigo-500/5';
    }
  }

  letterClass(state: string): string {
    switch (state) {
      case 'chosen': return 'bg-indigo-600 text-white';
      case 'correct': return 'bg-emerald-600 text-white';
      case 'wrong': return 'bg-rose-600 text-white';
      default: return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    }
  }

  // --- Kết quả ---
  private finish() {
    this.stopTimer();
    this.ttsService.stop();
    this.score = this.questions.filter((q, i) => this.answers[i] === q.answer).length;
    this.expGained = this.score * 10;
    this.userService.addExp(this.expGained);

    if (this.progressKey) {
      this.progressResult = this.quizService.saveProgress(this.progressKey, this.score, this.questions.length);
    }

    const details: QuizHistoryDetail[] = this.questions.map((q, i) => {
      const chosen = this.answers[i];
      return {
        questionText: `[${MONDAI_INFO[q.mondai].label}] ${q.question}`,
        furigana: q.translation,
        options: q.options.map((o, oi) => ({ text: o.text, isCorrect: oi === q.answer, explanation: o.note })),
        selectedAnswer: chosen !== null ? q.options[chosen].text : null,
        isCorrect: chosen === q.answer,
        explanation: [q.explanation, q.translation ? `Dịch: ${q.translation}` : ''].filter(Boolean).join('\n\n')
      };
    });
    const history: QuizHistory = {
      id: Date.now().toString(),
      date: Date.now(),
      mode: 'fixed',
      category: 'exam',
      lessonTitle: this.title,
      level: this.level,
      score: this.score,
      totalQuestions: this.questions.length,
      details
    };
    this.quizService.saveQuizHistory(history);
    this.reviewWrongOnly = this.score < this.questions.length;
    this.setView('result');
    window.scrollTo({ top: 0 });
  }

  get scorePercent(): number {
    return this.questions.length ? Math.round((this.score / this.questions.length) * 100) : 0;
  }

  get wrongCount(): number {
    return this.questions.length - this.score;
  }

  get mondaiStats(): { mondai: number; correct: number; total: number }[] {
    return this.mondaiList
      .map(m => {
        const idx = this.questions.map((q, i) => ({ q, i })).filter(({ q }) => q.mondai === m);
        return { mondai: m, correct: idx.filter(({ q, i }) => this.answers[i] === q.answer).length, total: idx.length };
      })
      .filter(s => s.total > 0);
  }

  chosenText(i: number): string {
    const chosen = this.answers[i];
    return chosen === null ? 'Chưa trả lời' : `${chosen + 1}. ${this.questions[i].options[chosen].text}`;
  }

  trackReview = (_: number, item: { i: number }) => item.i;

  get reviewItems(): { q: ExamQuestion; i: number }[] {
    const items = this.questions.map((q, i) => ({ q, i }));
    return this.reviewWrongOnly ? items.filter(({ q, i }) => this.answers[i] !== q.answer) : items;
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private setView(view: ExamView) {
    this.view = view;
    this.sessionChange.emit(view !== 'list');
  }

  // --- Phím tắt: 1-4 chọn đáp án, Enter/→ sang câu, ← câu trước (thi thử), F bật furigana ---
  @HostListener('window:keydown', ['$event'])
  onKeydown(e: KeyboardEvent) {
    if (this.view !== 'playing' || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target?.tagName)) return;
    const key = e.key.toLowerCase();
    const n = ['1', '2', '3', '4'].indexOf(key);
    if (n >= 0) {
      this.select(n);
      e.preventDefault();
    } else if (key === 'enter' || key === 'arrowright') {
      this.next();
      e.preventDefault();
    } else if (key === 'arrowleft') {
      this.prev();
    } else if (key === 'f') {
      this.toggleFurigana();
    }
  }
}
