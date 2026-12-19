'use client';

import { useLayoutEffect } from 'react';

export function useSetInputViewport(isActive: boolean, activeWeightIdx: number | null) {
  useLayoutEffect(() => {
    if (!isActive) return;
    const saveBar = document.getElementById('realtimeSaveBar');
    const timer = document.getElementById('intervalTimerBar');
    if (!saveBar || !timer) return;

    const viewport = window.visualViewport;
    const mobile = window.matchMedia('(max-width: 768px)');
    const panel = activeWeightIdx === null ? null : document.getElementById(`weightSliderPanel-${activeWeightIdx}`);
    let frame = 0;

    const revealField = () => {
      if (!mobile.matches || document.body.classList.contains('is-modal-open')) return;
      // Opening the slider blurs the input to dismiss the keyboard.
      const weight = panel?.closest('.is-weight-open')?.querySelector('.rt-weight-input');
      const active = document.activeElement;
      const field = active?.matches('.rt-stepper-input, .rt-weight-slider-panel *')
        ? active
        : weight;
      if (!field) return;

      const header = document.querySelector('.app-header');
      const top = Math.max(viewport?.offsetTop ?? 0, header?.getBoundingClientRect().bottom ?? 0) + 8;
      const bottom = Math.min(
        viewport ? viewport.offsetTop + viewport.height : window.innerHeight,
        saveBar.getBoundingClientRect().top,
        timer.hidden ? Infinity : timer.getBoundingClientRect().top
      ) - 8;
      const bounds = field.getBoundingClientRect();
      const row = field.closest('.rt-set-row');
      // Prefer the full set, then the plate summary, then the fine controls.
      const start = weight?.getBoundingClientRect().top ?? bounds.top;
      const end = [row, panel, panel?.querySelector('.rt-slider-fine-row')]
        .map((element) => element?.getBoundingClientRect().bottom)
        .find((edge) => edge !== undefined && edge >= bounds.bottom && edge - start <= bottom - top);
      const targetTop = end === undefined ? bounds.top : start;
      const delta = targetTop < top ? targetTop - top : Math.max(0, (end ?? bounds.bottom) - bottom);
      if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
    };

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(revealField);
    };
    const observer = new ResizeObserver(() => {
      document.body.style.setProperty('--save-bar-height', `${saveBar.offsetHeight}px`);
      schedule();
    });
    observer.observe(saveBar);
    observer.observe(timer);
    if (panel) observer.observe(panel);
    document.addEventListener('focusin', schedule);
    viewport?.addEventListener('resize', schedule);
    schedule();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener('focusin', schedule);
      viewport?.removeEventListener('resize', schedule);
      document.body.style.removeProperty('--save-bar-height');
    };
  }, [isActive, activeWeightIdx]);
}
