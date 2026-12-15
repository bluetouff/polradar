import { t } from './browser-copy';
import { investigationError } from './investigation-error';
import {
  createInvestigation,
  investigations,
  keyFor,
  reference,
  updateInvestigations,
} from './investigations-store';
import { savedParameters } from './saved-views';
import {
  comparisonParameters,
  comparisonPath,
} from '../lib/selection-links.mjs';
import { el } from './ui';

const root = document.querySelector<HTMLElement>('#investigation-action')!;
const dialog = root.querySelector<HTMLDialogElement>('dialog')!;
const form = root.querySelector<HTMLFormElement>('#investigation-add')!;
const choice = root.querySelector<HTMLSelectElement>('#investigation-choice')!;
const title = root.querySelector<HTMLInputElement>('#investigation-new-name')!;
const message = root.querySelector<HTMLElement>('#investigation-feedback')!;
const label = root.querySelector<HTMLLabelElement>(
  '[for=investigation-new-name]',
)!;
const opener = root.querySelector<HTMLButtonElement>('#investigation-open')!;
const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
if (root.dataset.path === '/studio/') opener.disabled = true;
const renderChoice = () => {
  title.hidden = label.hidden = Boolean(choice.value);
  title.disabled = title.hidden;
  title.required = !title.hidden;
};
choice.addEventListener('change', renderChoice);
opener.addEventListener('click', () => {
  choice.replaceChildren();
  message.textContent = '';
  title.value = '';
  submit.disabled = false;
  try {
    for (const dossier of investigations()) {
      const option = el('option', dossier.title);
      option.value = dossier.id;
      choice.append(option);
    }
    const option = el('option', t('Nouveau dossier', 'New research folder'));
    option.value = '';
    choice.append(option);
  } catch {
    message.textContent = t(
      'Le stockage local est indisponible. Consultez vos dossiers depuis Mon suivi.',
      'Browser storage is unavailable. Open your folders from My watchlist.',
    );
    submit.disabled = true;
  }
  renderChoice();
  dialog.showModal();
});

root
  .querySelector('#investigation-cancel')!
  .addEventListener('click', () => dialog.close());
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const path = root.dataset.path!;
    if (path === '/studio/')
      throw Error('Choisissez un graphique à enregistrer.');
    const { query, carried } = comparisonParameters({
      hash: location.hash,
      search: path === '/comparer/' ? location.search : '',
    });
    let url =
      path + (/^#version-[1-9]\d*$/.test(location.hash) ? location.hash : '');
    if (path === '/comparer/' || carried) {
      const saved = savedParameters('compare', query);
      if (saved) url = comparisonPath(new URLSearchParams(saved), path);
    }
    const item = reference({
      title: root.dataset.title,
      url,
      revision:
        document.querySelector<HTMLMetaElement>(
          'meta[name="polradar-copy-revision"]',
        )?.content ??
        root.dataset.revision ??
        null,
    });
    const chosen = choice.value;
    const name = title.value;
    await updateInvestigations((rows) => {
      const folder = chosen
        ? rows.find(({ id }) => id === chosen)
        : createInvestigation(name);
      if (!folder) throw Error('Le dossier sélectionné a été retiré.');
      if (!folder.items.some((entry) => keyFor(entry) === keyFor(item)))
        folder.items.push(item);
      return chosen ? rows : [...rows, folder];
    });
    message.textContent = t(
      'Référence enregistrée dans ce navigateur.',
      'Reference saved in this browser.',
    );
  } catch (error) {
    message.textContent = investigationError(
      error,
      t(
        'La référence n’a pas pu être enregistrée.',
        'The reference could not be saved.',
      ),
    );
  } finally {
    submit.disabled = false;
  }
});
root.hidden = false;
