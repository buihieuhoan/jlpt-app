import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RubySegment } from '../../core/services/grammar.service';

/**
 * Hiển thị câu tiếng Nhật đã tách đoạn: furigana (ruby), ô trống （　）
 * và ô sắp xếp ＿★＿. Có thể điền đáp án vào ô sau khi trả lời.
 */
@Component({
  selector: 'app-ruby-text',
  standalone: true,
  imports: [CommonModule],
  template: `<ng-container *ngFor="let s of segments">
    <span *ngIf="s.blank"
          class="mx-1 inline-block min-w-[4.5rem] border-b-2 px-2 text-center leading-tight"
          [ngClass]="blankFill ? 'border-emerald-500 font-bold text-emerald-700 dark:text-emerald-300' : 'border-slate-400 dark:border-slate-500'">{{ blankText(s) || nbsp }}</span>
    <span *ngIf="s.slot"
          class="mx-1 inline-block min-w-[3.5rem] border-b-2 px-1.5 text-center leading-tight"
          [ngClass]="slotClass(s)">{{ slotFill?.[s.slot - 1] || (s.star ? '★' : nbsp) }}</span>
    <span *ngIf="s.gap"
          class="mx-0.5 inline-block rounded px-1.5 leading-tight"
          [attr.data-gap-active]="isActiveGap(s.gap) ? '' : null"
          [ngClass]="gapClass(s.gap)">{{ gapFill?.[s.gap] || '（' + s.gap + '）' }}</span>
    <span *ngIf="s.t !== undefined" [ngClass]="highlight(s)"><ruby *ngIf="s.r && furigana; else plain">{{ s.t }}<rt>{{ s.r }}</rt></ruby><ng-template #plain>{{ s.t }}</ng-template></span>
  </ng-container>`
})
export class RubyTextComponent {
  @Input() segments: RubySegment[] = [];
  @Input() furigana = true;
  @Input() blankFill = '';
  @Input() slotFill: string[] | null = null;
  @Input() emphasize = true;

  // Câu có nhiều ô trống, đáp án dạng 「に／に」: mỗi ô điền phần tương ứng
  blankText(s: RubySegment): string {
    if (!this.blankFill) return '';
    const blanks = this.segments.filter(x => x.blank);
    const parts = this.blankFill.split(/[／/]/);
    return blanks.length > 1 && parts.length === blanks.length ? parts[blanks.indexOf(s)].trim() : this.blankFill;
  }
  // Chỗ trống có số của đoạn văn: chỗ đang hỏi được tô sáng, chỗ đã trả lời điền đáp án
  @Input() activeGap: string | null = null;
  @Input() gapFill: { [gap: string]: string } | null = null;

  isActiveGap(gap: string): boolean {
    return this.activeGap !== null && gap.replace(/[ab]$/, '') === this.activeGap;
  }

  gapClass(gap: string): string {
    const active = this.isActiveGap(gap);
    if (this.gapFill?.[gap]) {
      return active
        ? 'bg-emerald-100 font-bold text-emerald-800 ring-2 ring-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-200'
        : 'bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300';
    }
    return active
      ? 'bg-amber-100 font-bold text-amber-900 ring-2 ring-amber-400 dark:bg-amber-400/20 dark:text-amber-200'
      : 'bg-slate-100 font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  }

  readonly nbsp = ' ';

  highlight(s: RubySegment): string {
    if (!this.emphasize || !s.hl) return '';
    return s.hl === 2
      ? 'rounded bg-amber-100 font-bold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200'
      : 'font-semibold text-indigo-700 underline decoration-indigo-300 decoration-2 underline-offset-4 dark:text-indigo-300 dark:decoration-indigo-500/60';
  }

  slotClass(s: RubySegment): string {
    if (this.slotFill) {
      return s.star
        ? 'border-amber-500 bg-amber-100 font-bold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200'
        : 'border-indigo-400 font-semibold text-indigo-700 dark:text-indigo-300';
    }
    return s.star
      ? 'border-amber-500 font-bold text-amber-600 dark:text-amber-400'
      : 'border-slate-400 dark:border-slate-500';
  }
}
