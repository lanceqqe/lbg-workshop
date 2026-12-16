const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function connectScroll(sections: HTMLElement[], onProgress: (progress: number) => void) {
  let frame = 0;
  let scrollTop = window.scrollY;
  let starts: number[] = [];
  let arrival = 0;

  function read() {
    frame = 0;
    const index = starts.findIndex((start, i) => i > 0 && start > scrollTop + 1) - 1;
    if (index < 0) {
      onProgress(starts.length - 1);
      return;
    }
    const distance = Math.max(1, starts[index + 1] - starts[index] - arrival);
    const travelled = scrollTop - starts[index];
    const progress = travelled <= 1 ? 0 : travelled + 1 >= distance ? 1 : clamp(travelled / distance);
    onProgress(index + progress);
  }

  function onScroll() {
    scrollTop = window.scrollY;
    if (!frame) frame = requestAnimationFrame(read);
  }

  function sync() {
    scrollTop = window.scrollY;
    const inset = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    starts = sections.map((section) => Math.min(max, section.getBoundingClientRect().top + scrollTop - inset));
    arrival = Math.min(192, window.innerHeight * .24);
    if (frame) cancelAnimationFrame(frame);
    read();
  }

  // Keep a settled deep link at its station when the viewport changes height.
  function resize() {
    const index = starts.findIndex(start => Math.abs(start-scrollTop) <= 1);
    if (index >= 0) sections[index].scrollIntoView({block:'start'});
    sync();
  }
  const observer = new ResizeObserver(sync);
  observer.observe(document.querySelector('main')!);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', resize);
  window.addEventListener('pageshow', onScroll);
  sync();

  return {
    sync,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pageshow', onScroll);
    },
  };
}

export function alignAnchor() {
  const section = document.getElementById(location.hash.slice(1));
  if (section) section.scrollIntoView({ block: 'start' });
}
