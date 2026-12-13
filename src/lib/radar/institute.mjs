export function canonicalInstitute(name) {
  if (name === 'Ifop-Fiducial') return 'Ifop';
  return name === 'Élabe' ? 'Elabe' : name;
}
