import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-skeleton-loader',
  standalone: true,
  template: `
    <div 
      class="skeleton-item" 
      [style.width]="width" 
      [style.height]="height" 
      [style.border-radius]="borderRadius">
    </div>
  `,
  styles: [`
    .skeleton-item {
      background: linear-gradient(90deg, var(--surface-sunken) 25%, var(--border-subtle) 50%, var(--surface-sunken) 75%);
      background-size: 200% 100%;
      animation: skeleton-loading 1.5s infinite;
      display: inline-block;
    }

    @keyframes skeleton-loading {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
  `]
})
export class SkeletonLoader {
  @Input() width = '100%';
  @Input() height = '1rem';
  @Input() borderRadius = '0.375rem';
}