// Easter egg (plan §5a): the Amiga's Guru Meditation, in authentic red on black.
// Shown over the top of the screen; click, Enter or Escape dismisses it. It is announced as an alert
// with one plain sentence, takes focus only while shown and gives it back to the prompt afterwards.

export function showGuru({ screen, input, code, label }) {
  return new Promise((resolve) => {
    screen.querySelector('.guru')?.remove();
    const box = document.createElement('div');
    box.className = 'guru';
    box.tabIndex = 0;
    box.setAttribute('role', 'alert');
    box.setAttribute('aria-label', label);
    box.innerHTML = '<div class="guru-box" aria-hidden="true"><p>Software Failure.&nbsp;&nbsp;&nbsp;Press left mouse button to continue.</p><p class="code"></p></div>';
    box.querySelector('.code').textContent = `Guru Meditation ${code}`;
    const close = (e) => {
      if (e?.type === 'keydown' && !['Enter', 'Escape', ' '].includes(e.key)) return;
      e?.preventDefault?.();
      box.remove();
      document.removeEventListener('keydown', onKey, true);
      input.focus();
      resolve();
    };
    const onKey = (e) => close(e);
    box.addEventListener('click', close);
    document.addEventListener('keydown', onKey, true);
    screen.append(box);
    box.focus({ preventScroll: true });
  });
}
