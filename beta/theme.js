(() => {
  const root = document.documentElement;
  const button = document.getElementById('theme-toggle');
  const chrome = document.querySelector('meta[name="theme-color"]');
  const storageKey = 'experiment-results.theme';
  let active = false;

  function apply(dark) {
    root.dataset.theme = dark ? 'dark' : 'light';
    button.setAttribute('aria-pressed', String(dark));
    button.title = dark ? '切换至浅色模式' : '切换至深色模式';
    chrome.content = dark ? '#151617' : '#f6f7f9';
  }

  apply(root.dataset.theme === 'dark');
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) apply(event.newValue === 'dark');
  });
  button.addEventListener('click', async () => {
    if (active) return;
    active = true;
    button.classList.toggle('theme-hover-held', button.matches(':hover') && matchMedia('(hover: hover)').matches);
    button.classList.add('theme-switching');
    const dark = root.dataset.theme !== 'dark';
    const change = () => {
      apply(dark);
      try { localStorage.setItem(storageKey, root.dataset.theme); } catch {}
    };
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.style.setProperty('--theme-origin', x + 'px ' + y + 'px');
    root.style.setProperty('--theme-radius', Math.ceil(radius + 64) + 'px');
    try {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        change();
      } else if (document.startViewTransition && window.CSS?.registerProperty) {
        root.classList.add('theme-revealing');
        await document.startViewTransition(change).finished;
      } else {
        const wash = document.createElement('div');
        wash.className = 'theme-wash';
        wash.style.backgroundColor = dark ? '#101112' : '#fff';
        document.body.append(wash);
        try {
          await wash.animate([{clipPath:'circle(0 at var(--theme-origin))'},
            {clipPath:'circle(var(--theme-radius) at var(--theme-origin))'}],
            {duration:340,easing:'ease-out',fill:'forwards'}).finished;
          change();
          await wash.animate([{opacity:1},{opacity:0}],{duration:150}).finished;
        } finally { wash.remove(); }
      }
    } catch { change(); }
    finally {
      root.classList.remove('theme-revealing');
      requestAnimationFrame(() => {
        button.classList.remove('theme-switching','theme-hover-held');
        active = false;
      });
    }
  });
})();
