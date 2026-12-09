import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { EXAM_SECTIONS, ExamPaper, ExamQuestion, ExamSection, MondaiInfo, mondaiInfo } from '../../../core/services/exam.service';
import { RubySegment } from '../../../core/services/grammar.service';
import { TtsService } from '../../../core/services/tts.service';
import { RubyTextComponent } from '../../../shared/ruby-text/ruby-text.component';

interface MondaiGroup {
  mondai: number;
  info: MondaiInfo;
  questions: ExamQuestion[];
}

/** Xem đáp án & giải thích cả một đề thi thật (không tính điểm). */
@Component({
  selector: 'app-exam-answers',
  standalone: true,
  imports: [CommonModule, RubyTextComponent],
  templateUrl: './exam-answers.component.html'
})
export class ExamAnswersComponent implements OnChanges, OnDestroy {
  private tts = inject(TtsService);

  @Input({ required: true }) paper!: ExamPaper;
  @Input({ required: true }) section!: ExamSection;
  @Output() close = new EventEmitter<void>();
  @Output() practice = new EventEmitter<void>();

  groups: MondaiGroup[] = [];
  filter = 0;                    // 0 = mọi 問題
  furigana = true;
  hideAnswers = false;           // che đáp án để tự kiểm tra
  shown: { [id: string]: boolean } = {};

  ngOnChanges() {
    this.groups = EXAM_SECTIONS[this.section].mondai
      .map(m => ({ mondai: m, info: EXAM_SECTIONS[this.section].info[m], questions: this.paper.questions.filter(q => q.mondai === m) }))
      .filter(g => g.questions.length > 0);
  }

  ngOnDestroy() {
    this.tts.stop();
  }

  get sectionLabel(): string {
    return EXAM_SECTIONS[this.section].label;
  }

  get visibleGroups(): MondaiGroup[] {
    return this.filter ? this.groups.filter(g => g.mondai === this.filter) : this.groups;
  }

  info(q: ExamQuestion): MondaiInfo {
    return mondaiInfo(q);
  }

  // '問題１　漢字読み' -> '問題１'
  mondaiTag(g: MondaiGroup): string {
    return g.info.label.split('　')[0];
  }

  isShown(q: ExamQuestion): boolean {
    return !this.hideAnswers || !!this.shown[q.id];
  }

  toggleHide() {
    this.hideAnswers = !this.hideAnswers;
    this.shown = {};
  }

  questionSegments(q: ExamQuestion): RubySegment[] {
    return this.isShown(q) && q.questionRubyRevealed ? q.questionRubyRevealed : q.questionRuby;
  }

  slotFill(q: ExamQuestion): string[] | null {
    return this.isShown(q) && q.order ? q.order.map(i => q.options[i].text) : null;
  }

  // Đoạn văn 問題3: điền các chỗ trống đã được mở đáp án
  gapFill(group: MondaiGroup): { [gap: string]: string } {
    const fill: { [gap: string]: string } = {};
    group.questions.forEach(q => {
      if (q.gapFill && this.isShown(q)) Object.assign(fill, q.gapFill);
    });
    return fill;
  }

  // Phương án ngắn xếp 4 cột như đề in, dài thì 2 cột hoặc 1 cột
  optionCols(q: ExamQuestion): string {
    const longest = Math.max(...q.options.map(o => o.text.length));
    if (longest <= 7) return 'grid-cols-2 sm:grid-cols-4';
    if (longest <= 16) return 'sm:grid-cols-2';
    return '';
  }

  bubbleClass(q: ExamQuestion, i: number): string {
    return this.isShown(q) && i === q.answer ? 'is-correct' : '';
  }

  // Ghi chú cho các phương án có ghi chú (nghĩa / lý do sai)
  notedOptions(q: ExamQuestion): { no: number; note: string }[] {
    return q.options
      .map((o, i) => ({ no: i + 1, note: o.note }))
      .filter(o => !!o.note);
  }

  scrollTo(q: ExamQuestion) {
    document.getElementById('ans-' + q.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  speak(q: ExamQuestion) {
    const text = q.full
      || (q.mondai === 5 ? q.options[q.answer].text : q.question.replace('（　　）', q.options[q.answer].text));
    this.tts.stop();
    this.tts.speak(text.replace(/[【】]/g, ''), 'ja-JP');
  }

  trackQ = (_: number, q: ExamQuestion) => q.id;
}
