export function registryStatus(status: string) {
  return status === 'Investi par son parti' ||
    status === 'Investie par son parti'
    ? 'Investiture par un parti'
    : status;
}
