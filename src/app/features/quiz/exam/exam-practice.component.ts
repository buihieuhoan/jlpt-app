import { Component, EventEmitter, HostListener, Input, OnChanges, OnDestroy, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { EXAM_SECTIONS, ExamPaper, ExamQuestion, ExamSection, ExamService, MondaiInfo, mondaiInfo } from '../../../core/services/exam.service';
import { QuizHistory, QuizHistoryDetail, QuizProgress, QuizProgressResult, QuizService } from '../../../core/services/quiz.service';
import { RubySegment } from '../../../core/services/grammar.service';
import { UserService } from '../../../core/services/user.service';
import { TtsService } from '../../../core/services/tts.service';
import { FuriganaService } from '../../../core/services/furigana.service';
import { RubyTextComponent } from '../../../shared/ruby-text/ruby-text.component';
import { ExamAnswersComponent } from './exam-answers.component';

type ExamView = 'list' | 'playing' | 'result' | 'answers';
type ExamMode = 'practice' | 'exam';

@Component({
  selector: 'app-exam-practice',
  standalone: true,
  imports: [CommonModule, FormsModule, RubyTextComponent, ExamAnswersComponent],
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

  readonly sections = [EXAM_SECTIONS.vocab, EXAM_SECTIONS.grammar];
  section: ExamSection = localStorage.getItem('jlpt_exam_section') === 'grammar' ? 'grammar' : 'vocab';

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
    this.load();
  }

  get sec() {
    return EXAM_SECTIONS[this.section];
  }

  get mondaiList(): number[] {
    return this.sec.mondai;
  }

  info(q: ExamQuestion): MondaiInfo {
    return mondaiInfo(q);
  }

  setSection(section: ExamSection) {
    if (section === this.section) return;
    this.section = section;
    localStorage.setItem('jlpt_exam_section', section);
    if (!this.mondaiList.includes(this.drillMondai)) this.drillMondai = 1;
    this.load();
  }

  private load() {
    this.sub?.unsubscribe();
    this.loading = true;
    this.sub = this.examService.getPapers(this.level, this.section).subscribe(papers => {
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
    // giữ nguyên khoá cũ của phần 文字・語彙 để không mất thành tích đã lưu
    return this.section === 'vocab' ? `exam|${this.level}|${paper.exam}` : `exam-${this.section}|${this.level}|${paper.exam}`;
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
    this.begin(paper.questions, `Đề ${paper.label} · ${this.sec.label}${mode === 'exam' ? ' • Thi thử' : ''}`,
      mode === 'exam' ? this.sec.minutes * 60 : 0);
  }

  startDrill() {
    const shuffle = <T>(arr: T[]) => [...arr].sort(() => Math.random() - 0.5);
    let picked: ExamQuestion[];
    if (this.section === 'grammar' && this.drillMondai === 3) {
      // 問題3 đi theo đoạn văn: lấy trọn từng bài, giữ thứ tự câu trong bài
      picked = [];
      for (const p of shuffle(this.papers)) {
        if (this.drillCount && picked.length >= this.drillCount) break;
        picked.push(...p.questions.filter(q => q.mondai === 3));
      }
    } else {
      const pool = this.papers.flatMap(p => p.questions.filter(q => q.mondai === this.drillMondai));
      picked = shuffle(pool).slice(0, this.drillCount || pool.length);
    }
    this.mode = 'practice';
    this.progressKey = null;
    this.reviewSource = null;
    this.lastStart = () => this.startDrill();
    this.begin(picked, `Luyện ${this.sec.info[this.drillMondai].label.replace('　', ' ')} (${picked.length} câu)`, 0);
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

  // 文字・語彙 問題2: furigana của cách viết đúng chính là đáp án nên chỉ hiện sau khi trả lời
  showOptionRuby(q: ExamQuestion, revealed: boolean): boolean {
    return revealed || (this.furigana.show && !(q.section === 'vocab' && q.mondai === 2));
  }

  // 文法 問題2: sau khi trả lời điền cả 4 mảnh vào 4 ô theo thứ tự đúng
  slotFill(q: ExamQuestion, revealed: boolean): string[] | null {
    return revealed && q.order ? q.order.map(i => q.options[i].text) : null;
  }

  // 文法 問題3: chỗ trống đang hỏi, và đáp án của các chỗ trống đã trả lời trong cùng bài
  activeGap(q: ExamQuestion): string {
    return String(q.no);
  }

  gapFillFor(q: ExamQuestion): { [gap: string]: string } {
    const fill: { [gap: string]: string } = {};
    this.questions.forEach((other, i) => {
      // luyện tập: câu đã trả lời thì đã xem đáp án; thi thử: chỉ điền khi nộp bài
      const shown = this.view === 'result' || (this.mode === 'practice' && this.answers[i] !== null);
      if (other.mondai === 3 && other.exam === q.exam && other.gapFill && shown) Object.assign(fill, other.gapFill);
    });
    if (this.view === 'result' && q.gapFill) Object.assign(fill, q.gapFill);
    return fill;
  }

  // Dòng câu hỏi trong màn xem lại
  reviewSegments(q: ExamQuestion): RubySegment[] {
    if (q.section === 'grammar' && q.mondai === 3) return [{ t: q.full || q.question }];
    return this.questionSegments(q, true);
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
    this.scrollToActiveGap();
  }

  // 文法 問題3: cuộn khung đoạn văn tới chỗ trống đang hỏi (chỉ cuộn trong khung, không cuộn trang)
  private scrollToActiveGap() {
    setTimeout(() => {
      const gap = document.querySelector<HTMLElement>('[data-gap-active]');
      const box = gap?.closest<HTMLElement>('.overflow-y-auto');
      if (!gap || !box) return;
      const top = gap.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: 'smooth' });
    });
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

  // --- Xem đáp án & giải thích cả đề ---
  answersPaper: ExamPaper | null = null;

  openAnswers(paper: ExamPaper) {
    this.answersPaper = paper;
    this.setView('answers');
    window.scrollTo({ top: 0 });
  }

  practiceAnswersPaper() {
    if (this.answersPaper) this.startPaper(this.answersPaper, 'practice');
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
    const text = q.full
      || (q.mondai === 5 ? q.options[q.answer].text : q.question.replace('（　　）', q.options[q.answer].text));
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

  // Vòng tròn số phương án: tô đen khi chọn (như phiếu trả lời), xanh/đỏ khi đã xem đáp án
  bubbleClass(state: string): string {
    switch (state) {
      case 'chosen': return 'is-marked';
      case 'correct': return 'is-correct';
      case 'wrong': return 'is-wrong';
      default: return '';
    }
  }

  hasNotes(q: ExamQuestion): boolean {
    return q.options.some(o => !!o.note);
  }

  // Nhãn 問題 đóng khung như đề in: '問題１　漢字読み' -> '問題１'
  mondaiTag(q: ExamQuestion): string {
    return this.info(q).label.split('　')[0];
  }

  // Phương án ngắn xếp 4 cột trên một hàng như đề thật, dài thì 2 cột hoặc 1 cột
  optionCols(q: ExamQuestion): string {
    const longest = Math.max(...q.options.map(o => o.text.length));
    if (longest <= 7) return 'grid-cols-2 sm:grid-cols-4';
    if (longest <= 16) return 'sm:grid-cols-2';
    return '';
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
        questionText: `[${mondaiInfo(q).label}] ${q.question || q.full || ''}`,
        furigana: q.translation,
        options: q.options.map((o, oi) => ({ text: o.text, isCorrect: oi === q.answer, explanation: o.note })),
        selectedAnswer: chosen !== null ? q.options[chosen].text : null,
        isCorrect: chosen === q.answer,
        explanation: [
          q.grammar ? `Ngữ pháp: ${q.grammar}${q.grammarVi ? ' — ' + q.grammarVi : ''}` : '',
          q.full && q.section === 'grammar' ? `Câu đúng: ${q.full}` : '',
          q.explanation,
          q.translation ? `Dịch: ${q.translation}` : ''
        ].filter(Boolean).join('\n\n')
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
