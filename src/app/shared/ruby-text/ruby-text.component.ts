import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RubySegment } from '../../core/services/grammar.service';

/**
 * Hiển thị câu tiếng Nhật đã tách đoạn: furigana (ruby), ô trống （　）
 * và ô sắp xếp ＿★＿. Có thể điền đáp án vào ô sau khi trả lời.
 * `paper` = kiểu tờ đề JLPT: chữ đen, gạch chân đen, ô trống （　　）, không tô màu khi đang làm bài.
 */
@Component({
  selector: 'app-ruby-text',
  standalone: true,
  imports: [CommonModule],
  template: `<ng-container *ngFor="let s of segments">
    <ng-container *ngIf="s.blank">
      <span *ngIf="!paper"
            class="mx-1 inline-block min-w-[4.5rem] border-b-2 px-2 text-center leading-tight"
            [ngClass]="blankFill ? 'border-emerald-500 font-bold text-emerald-700 dark:text-emerald-300' : 'border-slate-400 dark:border-slate-500'">{{ blankText(s) || nbsp }}</span>
      <span *ngIf="paper" class="whitespace-nowrap">（<span class="inline-block min-w-[3.5em] text-center"
            [ngClass]="blankFill ? 'font-bold text-emerald-700 underline decoration-emerald-600 decoration-2 underline-offset-4' : ''">{{ blankText(s) || nbsp }}</span>）</span>
    </ng-container>
    <span *ngIf="s.slot"
          class="mx-1 inline-block min-w-[3.5rem] px-1.5 text-center leading-tight"
          [ngClass]="slotClass(s)">{{ slotFill?.[s.slot - 1] || (s.star ? '★' : nbsp) }}</span>
    <span *ngIf="s.gap"
          class="mx-0.5 inline-block px-1.5 leading-tight"
          [attr.data-gap-active]="isActiveGap(s.gap) ? '' : null"
          [ngClass]="gapClass(s.gap)">{{ gapFill?.[s.gap] || (paper ? s.gap : '（' + s.gap + '）') }}</span>
    <span *ngIf="s.t !== undefined" [ngClass]="highlight(s)"><ruby *ngIf="s.r && furigana; else plain">{{ s.t }}<rt>{{ s.r }}</rt></ruby><ng-template #plain>{{ s.t }}</ng-template></span>
  </ng-container>`
})
export class RubyTextComponent {
  @Input() segments: RubySegment[] = [];
  @Input() furigana = true;
  @Input() blankFill = '';
  @Input() slotFill: string[] | null = null;
  @Input() emphasize = true;
  @Input() paper = false;
  // Chỗ trống có số của đoạn văn: chỗ đang hỏi được tô sáng, chỗ đã trả lời điền đáp án
  @Input() activeGap: string | null = null;
  @Input() gapFill: { [gap: string]: string } | null = null;

  readonly nbsp = ' ';

  // Câu có nhiều ô trống, đáp án dạng 「に／に」: mỗi ô điền phần tương ứng
  blankText(s: RubySegment): string {
    if (!this.blankFill) return '';
    const blanks = this.segments.filter(x => x.blank);
    const parts = this.blankFill.split(/[／/]/);
    return blanks.length > 1 && parts.length === blanks.length ? parts[blanks.indexOf(s)].trim() : this.blankFill;
  }

  isActiveGap(gap: string): boolean {
    return this.activeGap !== null && gap.replace(/[ab]$/, '') === this.activeGap;
  }

  gapClass(gap: string): string {
    const active = this.isActiveGap(gap);
    const filled = !!this.gapFill?.[gap];
    if (this.paper) {
      // như đề thật: số chỗ trống trong khung chữ nhật; chỗ đang hỏi viền đậm
      if (filled) return 'border border-emerald-600 font-bold text-emerald-700' + (active ? ' border-2' : '');
      return active ? 'border-2 border-[#111] bg-amber-100 font-bold text-[#111]' : 'border border-[#111] text-[#111]';
    }
    if (filled) {
      return active
        ? 'rounded bg-emerald-100 font-bold text-emerald-800 ring-2 ring-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-200'
        : 'rounded bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300';
    }
    return active
      ? 'rounded bg-amber-100 font-bold text-amber-900 ring-2 ring-amber-400 dark:bg-amber-400/20 dark:text-amber-200'
      : 'rounded bg-slate-100 font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  }

  highlight(s: RubySegment): string {
    if (!this.emphasize || !s.hl) return '';
    if (this.paper) return 'underline decoration-[#111] decoration-[1.5px] underline-offset-[6px]';
    return s.hl === 2
      ? 'rounded bg-amber-100 font-bold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200'
      : 'font-semibold text-indigo-700 underline decoration-indigo-300 decoration-2 underline-offset-4 dark:text-indigo-300 dark:decoration-indigo-500/60';
  }

  slotClass(s: RubySegment): string {
    if (this.paper) {
      if (this.slotFill) {
        return s.star
          ? 'border-b-[1.5px] border-[#111] bg-amber-100 font-bold text-[#111]'
          : 'border-b-[1.5px] border-[#111] text-[#111]';
      }
      return 'border-b-[1.5px] border-[#111] text-[#111]';
    }
    if (this.slotFill) {
      return s.star
        ? 'border-b-2 border-amber-500 bg-amber-100 font-bold text-amber-900 dark:bg-amber-400/20 dark:text-amber-200'
        : 'border-b-2 border-indigo-400 font-semibold text-indigo-700 dark:text-indigo-300';
    }
    return s.star
      ? 'border-b-2 border-amber-500 font-bold text-amber-600 dark:text-amber-400'
      : 'border-b-2 border-slate-400 dark:border-slate-500';
  }
}
