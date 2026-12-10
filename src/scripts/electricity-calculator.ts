import {
  electricityCaseProfiles,
  electricityComparison,
  maxAnnualKwh,
} from '../lib/electricity-tax.mjs';
import { euro } from '../lib/csg-paie.mjs';
const form = document.querySelector<HTMLFormElement>('#energy-form')!;
const power = form.querySelector<HTMLSelectElement>('#power')!;
const tariff = form.querySelector<HTMLSelectElement>('#tariff-option')!;
const volume = form.querySelector<HTMLInputElement>('#volume')!;
const offPeakRow = document.getElementById('off-peak-row')!;
const offPeak = form.querySelector<HTMLInputElement>('#off-peak-volume')!;
const subscription = form.querySelector<HTMLInputElement>(
  '#include-subscription',
)!;
const transmission = form.querySelector<HTMLInputElement>('#transmission')!;
const selectedRate = document.getElementById('energy-rate')!;
const baseline = document.getElementById('energy-base')!;
const baselineLabel = document.getElementById('energy-base-label')!;
const error = form.querySelector<HTMLElement>('#energy-error')!;
const context = document.getElementById('energy-context')!;
const output = document.getElementById('energy-output')!;
const fixedTotal = document.getElementById('energy-subscription-total')!;
const language = form.dataset.electricityLanguage === 'en' ? 'en' : 'fr';
const english = language === 'en';
const locale = english ? 'en-GB' : 'fr-FR';
const limit = maxAnnualKwh.toLocaleString(locale);
const money = (cents: number) => euro(cents, language);
function annualKwh(input: HTMLInputElement) {
  const text = input.value.trim();
  const valid = english
    ? /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/u.test(
        text,
      )
    : /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/u.test(text);
  return valid ? Number(text.replace(/[, \u00a0\u202f]/gu, '')) : NaN;
}
function applyTariffOption() {
  const isOffPeak = tariff.value === 'off-peak';
  offPeakRow.hidden = offPeak.disabled = !isOffPeak;
  for (const option of power.querySelectorAll<HTMLOptionElement>(
    '[data-off-peak-only]',
  ))
    option.hidden = option.disabled = !isOffPeak;
  if (power.selectedOptions[0]?.disabled) power.value = '6';
}
function render() {
  const value = annualKwh(volume);
  const offPeakKwh = tariff.value === 'off-peak' ? annualKwh(offPeak) : null;
  const kva = Number(power.value);
  const percent = transmission.valueAsNumber;
  const comparison = electricityComparison(kva, value, percent, {
    offPeakKwh,
    includeSubscription: subscription.checked,
  });
  if (!comparison) {
    const field =
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= maxAnnualKwh &&
      offPeakKwh !== null
        ? offPeak
        : volume;
    field.setAttribute('aria-invalid', 'true');
    error.textContent =
      field === offPeak
        ? english
          ? 'Enter a whole number of off-peak kWh within your annual total.'
          : 'Indiquez les kWh entiers en heures creuses compris dans votre total annuel.'
        : english
          ? 'Enter a whole number from 0 to ' + limit + ' kWh.'
          : 'Saisissez un nombre entier entre 0 et ' + limit + ' kWh.';
    error.hidden = false;
    output.hidden = true;
    baseline.textContent = '—';
    context.textContent = '';
    field.focus();
    return;
  }
  error.hidden = true;
  volume.removeAttribute('aria-invalid');
  offPeak.removeAttribute('aria-invalid');
  baseline.textContent = money(comparison.current);
  baselineLabel.textContent = english
    ? subscription.checked
      ? 'Standing charge included · 1 August 2026 tariff'
      : 'Usage only · 1 August 2026 tariff'
    : subscription.checked
      ? 'Abonnement de référence inclus · Tarif du 1ᵉʳ août 2026'
      : 'Consommation seule · Tarif du 1ᵉʳ août 2026';
  fixedTotal.hidden = !subscription.checked;
  fixedTotal.textContent = subscription.checked
    ? money(comparison.subscription) +
      (english
        ? ' annual standing charge including tax, held constant in all scenarios.'
        : ' d’abonnement annuel TTC, comptés à l’identique avant et après.')
    : '';
  document.getElementById('energy-combined-gain')!.textContent = money(
    comparison.combinedDifference,
  );
  document.getElementById('energy-combined-amount')!.textContent = money(
    comparison.combined,
  );
  const cap = Math.max(
    ...comparison.alternatives.map((item) => item.fullDifference),
  );
  document.getElementById('energy-limit')!.textContent = money(cap);
  for (const item of comparison.alternatives) {
    const row = output.querySelector('[data-case="' + item.measure + '"]')!;
    row.querySelector('[data-amount]')!.textContent = money(item.amount);
    row.querySelector('[data-difference]')!.textContent = money(
      item.difference,
    );
    row.querySelector('[data-full]')!.textContent = money(item.fullDifference);
    row
      .querySelector('[data-cap]')!
      .setAttribute(
        'width',
        String(cap ? (100 * item.fullDifference) / cap : 0),
      );
    row
      .querySelector('[data-bar]')!
      .setAttribute('width', String(cap ? (100 * item.difference) / cap : 0));
  }
  output.hidden = false;
  const option =
    offPeakKwh === null
      ? english
        ? 'Base plan'
        : 'option Base'
      : offPeakKwh.toLocaleString(locale) +
        (english ? ' off-peak kWh' : ' kWh en heures creuses');
  const usage = [value.toLocaleString(locale) + ' kWh', kva + ' kVA', option];
  context.textContent = (
    english
      ? [
          ...usage,
          '1 August 2026 tariff',
          subscription.checked
            ? 'standing charge included'
            : 'excludes standing charge',
          percent + '% passed through',
        ]
      : [
          ...usage,
          'tarif du 1er août 2026',
          subscription.checked ? 'abonnement inclus' : 'hors abonnement',
          percent + ' % de transmission',
        ]
  ).join(' · ');
}
form.addEventListener('submit', (event) => {
  event.preventDefault();
  render();
});
form.addEventListener('input', (event) => {
  if (event.target === transmission) {
    selectedRate.textContent = transmission.value + ' %';
    transmission.setAttribute(
      'aria-valuetext',
      transmission.value + (english ? ' per cent' : ' pour cent'),
    );
    if (!output.hidden) render();
    return;
  }
  if (event.target === tariff) applyTariffOption();
  output.hidden = true;
  baseline.textContent = '—';
  error.hidden = true;
  volume.removeAttribute('aria-invalid');
  offPeak.removeAttribute('aria-invalid');
  context.textContent = english
    ? 'Calculate to update the amounts.'
    : 'Validez pour afficher les montants.';
});
for (const button of form.querySelectorAll<HTMLButtonElement>(
  '[data-example]',
)) {
  button.addEventListener('click', () => {
    const profile = electricityCaseProfiles.find(
      (p) => p.kva === Number(button.dataset.example),
    )!;
    volume.value = String(profile.referenceKwh);
    tariff.value = 'base';
    applyTariffOption();
    power.value = String(profile.kva);
    render();
  });
}
applyTariffOption();
form.hidden = false;
