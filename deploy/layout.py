"""Resolve reviewed installation settings only on the deployment host."""
import hashlib
import json
import os
import re
import stat

PROFILE_SHA256 = 'fd576db7651c655b15e92500668d0b0d8e5c03f1f1acff7865ef13919524d816'
MARKER = re.compile(r'@@([A-Z_]+)@@')


def load(path):
    # The profile is not part of any public bundle. Its digest commits to the
    # entire private file, including its random salt, before any substitution.
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077:
            raise ValueError('Private installation profile required')
        data = stream.read(16385)
    if len(data) > 16384 or hashlib.sha256(data).hexdigest() != PROFILE_SHA256:
        raise ValueError('Installation profile mismatch')
    values = json.loads(data)['settings']

    def render(template):
        binary = isinstance(template, bytes)
        text = template.decode('utf-8') if binary else template
        result = MARKER.sub(lambda match: values[match[1]], text)
        if '@@' in result:
            raise ValueError('Incomplete installation profile')
        return result.encode('utf-8') if binary else result

    return render
