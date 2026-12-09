export {};

const panel = document.querySelector<HTMLElement>('[data-english-edition]');
const notice = panel?.querySelector<HTMLElement>('.en-edition-alert');
if (panel && notice) {
  const update = () => {
    const revision = new URLSearchParams(location.hash.slice(1)).get(
      'revision',
    );
    notice.hidden = !revision || !/^[0-9a-f]{40}$/.test(revision);
    if (!notice.hidden) {
      notice.textContent =
        revision === panel.dataset.englishEdition
          ? 'You are viewing the edition named in this link.'
          : 'This link names an earlier or different edition. The comparison below is from the edition currently served.';
    }
  };
  window.addEventListener('hashchange', update);
  update();
}
