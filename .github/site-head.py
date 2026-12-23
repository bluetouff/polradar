"""Stop superseded main builds at phase boundaries without changing the checkout."""
import os
import re
import subprocess
import sys


def current(sha):
    if not re.fullmatch(r'[0-9a-f]{40}', sha):
        raise ValueError('Révision attendue invalide')
    # Public repository, checkout credentials disabled. No Actions write access.
    command = ['git', 'ls-remote', '--exit-code', '--refs', 'origin', 'refs/heads/main']
    for attempt in range(2):
        try:
            ref = subprocess.check_output(command, text=True, timeout=10, stderr=subprocess.DEVNULL)
            break
        except subprocess.SubprocessError:
            if attempt:
                raise
    match = re.fullmatch(r'([0-9a-f]{40})\trefs/heads/main\n?', ref)
    if not match:
        raise ValueError('Réponse Git invalide')
    return match[1] == sha


def main():
    active = True
    if os.environ['GITHUB_EVENT_NAME'] == 'push':
        if os.environ['GITHUB_REF'] != 'refs/heads/main':
            raise SystemExit('Branche de publication inattendue')
        active = current(os.environ['GITHUB_SHA'])
        if not active:
            print('::notice::Une révision plus récente de main prend le relais.', file=sys.stderr)
    print('true' if active else 'false')


if __name__ == '__main__':
    main()
