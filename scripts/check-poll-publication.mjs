import { checkPollPublication } from '../src/lib/poll-publication.mjs';

const minutes = process.argv[2];
if (!/^[1-9][0-9]?$/.test(minutes ?? '')) {
  throw Error('Indiquer la durée maximale du traitement, en minutes.');
}
// Reserve an additional minute for a request already handed to the runner.
checkPollPublication(new Date(), undefined, Number(minutes) + 1);
