#!/usr/bin/env python3
"""Operator-run installation/update. Never invoked by the static-site deployer."""
import argparse
from datetime import datetime, timezone
import grp
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import runpy
import shutil
import stat
import subprocess
import tempfile
import time


if __name__ == '__main__':
    directory = Path(__file__).resolve().parent
    render = runpy.run_path(str(directory / 'layout.py'))['load'](directory / 'layout.json')
else:
    # The test suite checks the public templates without installation settings.
    def render(template):
        return template


BUNDLE = ('generate.py', 'native.py', 'native-templates.json', 'GOACCESS-LICENSE.txt', 'index.html', 'viewer.mjs', 'viewer.css', 'polradar-stats.service', 'polradar-stats.timer', 'install.py', 'layout.py')
VHOST = Path(render('@@VHOST@@'))
INCLUDE = Path(render('@@STATS_CONF@@'))
AUTH = Path(render('@@AUTH@@'))
STATE = Path(render('@@STATS_STATE@@'))
SHARE = Path(render('@@VIEW@@'))
LIB = Path(render('@@STATS_LIB@@'))
UNITS = Path(render('@@UNITS@@'))
BACKUPS = Path(render('@@BACKUPS@@'))
CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
LEGACY_NATIVE_ALIAS = render('AliasMatch "^/stats/goaccess[.](html|js|css|woff)$" @@STATS_STATE@@/native/goaccess.$1')
NATIVE_ALIAS = render('''AliasMatch "^/stats/GoAccess[.]html$" @@STATS_STATE@@/native/goaccess.html
AliasMatch "^/stats/goaccess[.](js|css|woff)$" @@STATS_STATE@@/native/goaccess.$1
RedirectMatch 302 ^/stats/goaccess[.]html$ /stats/GoAccess.html''')
NATIVE_TYPES = render('''<Directory @@STATS_STATE@@/native>
    Options None
    AllowOverride None
    AddType text/html .html
    AddType text/javascript .js
    AddType text/css .css
    AddType font/woff .woff
    Require all denied
</Directory>''')
REPORT_ALIAS = render('Alias /stats/report.json @@STATS_STATE@@/report.json')
APACHE = render('''# Private GoAccess viewer. Root-owned. Included only in Polradar HTTPS.
LogFormat "%h %l %u %t \\"%m %U %H\\" %>s %b \\"%{Referer}i\\" \\"%{User-Agent}i\\"" polradar_stats_combined
SetEnvIf Request_URI "^/stats(?:/|$)" polradar_stats_request
CustomLog @@STATS_LOG@@/access.log polradar_stats_combined env=!polradar_stats_request
Alias /stats/report.json @@STATS_STATE@@/report.json
Alias /stats/ @@VIEW@@/
<Directory @@VIEW@@>
    Options -Indexes -ExecCGI
    AllowOverride None
    DirectoryIndex index.html
    AddType text/javascript .mjs
    AddType text/css .css
    AddType text/html .html
    Require all denied
</Directory>
<Directory @@STATS_STATE@@>
    Options -Indexes -ExecCGI
    AllowOverride None
    AddType application/json .json
    Require all denied
</Directory>
<LocationMatch "^/stats(?:/|$)">
    AuthType Basic
    AuthName "Polradar - GoAccess"
    AuthUserFile @@AUTH@@
    Require valid-user
    Header always set Cache-Control "private, no-store, max-age=0"
    Header always set X-Robots-Tag "noindex, nofollow, noarchive"
    Header always set Referrer-Policy "no-referrer"
    Header always set X-Content-Type-Options "nosniff"
    Header always set Content-Security-Policy "CSP_PLACEHOLDER"
</LocationMatch>
RedirectMatch 302 ^/stats$ /stats/
''').replace('CSP_PLACEHOLDER', CSP)
PRIVATE_LOCATION = APACHE[APACHE.index('<LocationMatch'):APACHE.index('RedirectMatch')].strip()


def native_config(text):
    if text.count(PRIVATE_LOCATION) != 1 or text.count(REPORT_ALIAS) != 1:
        raise ValueError('Existing private statistics routing requires review')
    if text.count(NATIVE_ALIAS) == 1 and text.count(NATIVE_TYPES) == 1:
        if text.index(NATIVE_ALIAS) >= text.index(REPORT_ALIAS):
            raise ValueError('Unexpected GoAccess alias order')
        return text
    if text.count(LEGACY_NATIVE_ALIAS) == 1 and text.count(NATIVE_TYPES) == 1:
        if text.index(LEGACY_NATIVE_ALIAS) >= text.index(REPORT_ALIAS):
            raise ValueError('Unexpected GoAccess alias order')
        return text.replace(LEGACY_NATIVE_ALIAS, NATIVE_ALIAS)
    if '/stats/goaccess' in text or '/stats/GoAccess' in text or '/native/goaccess' in text or NATIVE_TYPES in text:
        raise ValueError('Existing GoAccess HTML alias requires review')
    return text.replace(REPORT_ALIAS, NATIVE_ALIAS + '\n' + NATIVE_TYPES + '\n' + REPORT_ALIAS)


APACHE = native_config(APACHE)
LOGROTATE = render('''@@STATS_LOG@@/access.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    create 0640 root polradarstats
    sharedscripts
    postrotate
        /usr/sbin/apache2ctl graceful > /dev/null
    endscript
}
''')


def run(args, *, timeout=320):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=timeout).stdout


def make_directory(path, mode):
    # The operator's restrictive umask also applies through sudo. Apply the
    # reviewed traversal permissions explicitly after creation.
    path.mkdir(mode=mode)
    path.chmod(mode)


def patched_vhost(text):
    if len(re.findall(r'<VirtualHost\b', text, re.I)) != 1 or len(re.findall(r'</VirtualHost>', text, re.I)) != 1:
        raise ValueError('Expected one HTTPS vhost; manual review required')
    if not re.search(r'^\s*ServerName\s+polradar\.fr\s*$', text, re.M):
        raise ValueError('Unexpected vhost identity')
    if re.search(r'(?im)^\s*(?:CustomLog|Alias|ScriptAlias)\b', text) or str(INCLUDE) in text or 'polradar-stats' in text or re.search(r'<Location', text, re.I):
        raise ValueError('Existing routing or logging requires manual review')
    return re.sub(r'</VirtualHost>', render('    Include @@STATS_CONF@@\n</VirtualHost>'), text, count=1, flags=re.I)


def verify_bundle(directory):
    manifest = json.loads((directory / 'manifest.json').read_text())
    if not re.fullmatch(r'[a-f0-9]{40}', manifest.get('sourceCommit', '')) or set(manifest.get('files', {})) != set(BUNDLE):
        raise ValueError('Invalid bundle manifest')
    for name in BUNDLE:
        path = directory / name
        if path.is_symlink() or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != manifest['files'][name]:
            raise ValueError('Bundle integrity failure')
    return manifest


def install(directory):
    if os.geteuid() != 0:
        raise ValueError('Run this reviewed installer as the operator with sudo')
    manifest = verify_bundle(directory)
    if not VHOST.is_file() or VHOST.is_symlink() or not AUTH.is_file() or AUTH.is_symlink():
        raise ValueError('Expected Apache vhost and dedicated Polradar authentication file')
    for path in (VHOST, AUTH):
        if path.stat().st_uid != 0 or path.stat().st_mode & 0o022:
            raise ValueError('Apache configuration or authentication permissions require review')
    if any(p.exists() for p in [INCLUDE, STATE, SHARE, LIB, Path(render('@@STATS_LOG@@')), Path(render('@@ROTATE@@')), Path(render('@@UNITS@@/polradar-stats.service')), Path(render('@@UNITS@@/polradar-stats.timer'))]):
        raise ValueError('Installation already exists; do not overwrite it')
    if not all(Path(p).is_file() for p in ['/usr/sbin/nologin', '/usr/bin/goaccess', '/usr/sbin/logrotate']):
        raise ValueError('Required Debian executable unavailable')
    try:
        pwd.getpwnam('polradarstats')
    except KeyError:
        pass
    else:
        raise ValueError('Existing service identity requires review')
    for group in ['www-data']:
        grp.getgrnam(group)
    if 'GoAccess - 1.12.' not in run(['/usr/bin/goaccess', '--version']):
        raise ValueError('This bundle was validated for GoAccess 1.12')
    modules = run(['/usr/sbin/apache2ctl', '-M'])
    if not all(module in modules for module in ['alias_module', 'auth_basic_module', 'authn_file_module', 'authz_user_module', 'headers_module', 'setenvif_module', 'mime_module', 'dir_module']):
        raise ValueError('Required Apache modules unavailable')
    original = VHOST.read_text()
    replacement = patched_vhost(original)
    backup = BACKUPS / ('polradar-stats-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ'))
    make_directory(backup, 0o700)
    (backup / 'vhost.conf').write_text(original)
    (backup / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    rollback = f'''#!/bin/sh
set -eu
systemctl disable --now polradar-stats.timer
cp '{backup}/vhost.conf' '{VHOST}'
/usr/sbin/apache2ctl configtest
systemctl reload apache2
# Report and installed files are kept private for inspection.
'''
    (backup / 'rollback.sh').write_text(rollback)
    (backup / 'rollback.sh').chmod(0o700)
    run(['/usr/sbin/useradd', '--system', '--no-create-home', '--user-group', '--home-dir', '/nonexistent', '--shell', '/usr/sbin/nologin', 'polradarstats'])
    uid = pwd.getpwnam('polradarstats').pw_uid
    www = grp.getgrnam('www-data').gr_gid
    log_group = grp.getgrnam('polradarstats').gr_gid
    for path in [STATE, SHARE, LIB]:
        make_directory(path, 0o750 if path == STATE else 0o755)
    os.chown(STATE, uid, www)
    logdir = Path(render('@@STATS_LOG@@')); make_directory(logdir, 0o750); os.chown(logdir, 0, log_group)
    logfile = logdir / 'access.log'; logfile.touch(mode=0o640); logfile.chmod(0o640); os.chown(logfile, 0, log_group)
    for name in ('viewer.mjs', 'viewer.css', 'index.html'):
        atomic_copy(directory / name, SHARE / name, expected_digest=manifest['files'][name])
    for name in ('generate.py', 'native.py', 'native-templates.json', 'GOACCESS-LICENSE.txt'):
        atomic_copy(directory / name, LIB / name, expected_digest=manifest['files'][name])
    for name in ['polradar-stats.service', 'polradar-stats.timer']:
        destination = UNITS / name
        atomic_copy(directory / name, destination, expected_digest=manifest['files'][name])
    INCLUDE.write_text(APACHE); INCLUDE.chmod(0o644)
    Path(render('@@ROTATE@@')).write_text(LOGROTATE)
    try:
        VHOST.write_text(replacement)
        run(['/usr/sbin/apache2ctl', 'configtest'])
        run(['/bin/systemctl', 'daemon-reload'])
        run(['/bin/systemctl', 'start', 'polradar-stats.service'])
        run(['/bin/systemctl', 'reload', 'apache2'])
        run(['/bin/systemctl', 'enable', '--now', 'polradar-stats.timer'])
    except Exception:
        subprocess.run(['/bin/systemctl', 'disable', '--now', 'polradar-stats.timer'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30, check=False)
        VHOST.write_text(original)
        run(['/usr/sbin/apache2ctl', 'configtest'])
        run(['/bin/systemctl', 'reload', 'apache2'])
        raise ValueError(f'Activation stopped; original vhost restored. Inspect {backup}') from None
    print(json.dumps({'installed': True, 'sourceCommit': manifest['sourceCommit'], 'reportUrl': 'https://polradar.fr/stats/', 'rollback': str(backup / 'rollback.sh'), 'logStartedAt': datetime.now(timezone.utc).isoformat()}))


def checked_file(path, uid=0):
    if path.is_symlink() or not path.is_file() or path.stat().st_uid != uid or path.stat().st_mode & 0o022:
        raise ValueError('Existing private installation requires review')


def checked_directory(path, uid=0):
    if path.is_symlink() or not path.is_dir() or path.stat().st_uid != uid or path.stat().st_mode & 0o022:
        raise ValueError('Unsafe installed directory')


def checked_report(path, uid):
    checked_file(path, uid)
    metadata = path.stat()
    if metadata.st_mode & 0o007:
        raise ValueError('Report permissions require review')
    if metadata.st_size > 20 * 1024 * 1024:
        raise ValueError('Report exceeds its bound')
    report = json.loads(path.read_text(encoding='utf-8'))
    if (not isinstance(report, dict) or type(report.get('schemaVersion')) is not int
            or report['schemaVersion'] != 1 or report.get('status') not in ('ready', 'waiting')):
        raise ValueError('Report format invalid')
    return metadata


def checked_warmup(path, uid, previous):
    checked_directory(path.parent, uid)
    if path.parent.stat().st_mode & 0o077:
        raise ValueError('Unsafe cache directory')
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as stream:
        metadata = os.fstat(stream.fileno())
        if (not stat.S_ISREG(metadata.st_mode) or metadata.st_uid != uid or metadata.st_mode & 0o027
                or metadata.st_size > 1024 or (previous and os.path.samestat(previous, metadata))):
            raise ValueError('Invalid GoAccess cache progress file')
        progress = json.loads(stream.read(1025))
    if not isinstance(progress, dict) or set(progress) != {'completedDays', 'totalDays'}:
        raise ValueError('Invalid GoAccess cache progress')
    complete, total = progress['completedDays'], progress['totalDays']
    if type(complete) is not int or type(total) is not int or not 0 < complete < total:
        raise ValueError('Invalid GoAccess cache progress')
    return progress


def save_pending_report(path, destination, uid):
    if path.exists() or path.is_symlink():
        checked_file(path, uid)
        if path.stat().st_size > 20 * 1024 * 1024:
            raise ValueError('Temporary report exceeds its bound')
        shutil.copyfile(path, destination)
        destination.chmod(0o600)
        path.unlink()


def wait_for_collector():
    # Allow for the current 300-second oneshot limit and systemd settling.
    deadline = time.monotonic() + 310
    while (remaining := deadline - time.monotonic()) > 0:
        # --all prints the empty Job property when nothing is queued.
        status = run(['/bin/systemctl', 'show', 'polradar-stats.service', '--all',
                      '-p', 'ActiveState', '-p', 'MainPID', '-p', 'Job'], timeout=min(remaining, 5))
        properties = dict(line.split('=', 1) for line in status.splitlines() if '=' in line)
        if (properties.get('ActiveState') in ('inactive', 'failed')
                and properties.get('MainPID') == '0' and properties.get('Job') == ''):
            return
        time.sleep(min(1, max(0, deadline - time.monotonic())))
    raise ValueError('Timed out waiting for the current Polradar generation')


def atomic_copy(source, target, mode=0o644, uid=0, gid=0, expected_digest=None):
    # Target directories are checked before writing; a temporary sibling is
    # replaced atomically. Never open an existing target for truncation.
    fd, name = tempfile.mkstemp(dir=target.parent, prefix='.polradar-update-')
    temporary = Path(name)
    try:
        with os.fdopen(fd, 'wb') as output:
            content = source.read_bytes()
            if expected_digest is not None and hashlib.sha256(content).hexdigest() != expected_digest:
                raise ValueError('Bundle changed after verification')
            if expected_digest is not None and source.name in ('generate.py', 'polradar-stats.service'):
                content = render(content)
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
        os.chmod(temporary, mode)
        os.chown(temporary, uid, gid)
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)


def update(directory):
    if os.geteuid() != 0:
        raise ValueError('Run this reviewed update as the operator with sudo')
    manifest = verify_bundle(directory)
    uid = pwd.getpwnam('polradarstats').pw_uid
    for path in (VHOST, INCLUDE, AUTH):
        checked_file(path)
    if AUTH.stat().st_mode & 0o007:
        raise ValueError('Authentication file permissions require review')
    for path in (SHARE, LIB):
        checked_directory(path)
    checked_directory(STATE, uid)
    if STATE.stat().st_mode & 0o007:
        raise ValueError('Unexpected private state directory')
    targets = {name: SHARE / name for name in ('index.html', 'viewer.mjs', 'viewer.css')}
    targets.update({name: LIB / name for name in ('generate.py', 'native.py', 'native-templates.json', 'GOACCESS-LICENSE.txt')})
    optional = {'native.py', 'native-templates.json', 'GOACCESS-LICENSE.txt'}
    absent = {name for name in optional if not os.path.lexists(targets[name])}
    for name, path in targets.items():
        if name not in absent:
            checked_file(path)
    config_before = INCLUDE.read_text()
    config_after = native_config(config_before)
    change_config = config_after != config_before
    # The existing auth, CSP, log rotation and units are kept byte for byte.
    for name in ('polradar-stats.service', 'polradar-stats.timer'):
        installed = UNITS / name
        checked_file(installed)
        if installed.read_bytes() != render((directory / name).read_bytes()):
            raise ValueError('Modified service unit requires manual review')
    if 'GoAccess - 1.12.' not in run(['/usr/bin/goaccess', '--version']):
        raise ValueError('This update was validated for GoAccess 1.12')
    run(['/usr/sbin/apache2ctl', 'configtest'])
    timer = run(['/bin/systemctl', 'show', 'polradar-stats.timer', '-p', 'ActiveState', '--value']).strip()
    if timer not in ('active', 'inactive'):
        raise ValueError('Timer state requires review')
    backup = Path(tempfile.mkdtemp(dir=BACKUPS, prefix='polradar-stats-update-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-'))
    backup.chmod(0o700)
    (backup / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    saved = False
    resume_timer = True
    warmup = None
    try:
        run(['/bin/systemctl', 'stop', 'polradar-stats.timer'])
        wait_for_collector()
        report = STATE / 'report.json'
        pending = STATE / 'report.tmp'
        previous_stat = checked_report(report, uid)
        marker = STATE / 'history' / 'warmup.json'
        try:
            previous_warmup = marker.lstat()
        except FileNotFoundError:
            previous_warmup = None
        for name, path in targets.items():
            if name in absent:
                continue
            shutil.copyfile(path, backup / name)
            (backup / name).chmod(0o600)
        shutil.copyfile(report, backup / 'report.json')
        (backup / 'report.json').chmod(0o600)
        save_pending_report(pending, backup / 'previous-report.tmp', uid)
        if change_config:
            (backup / 'apache.conf').write_text(config_before)
            (backup / 'apache.conf').chmod(0o600)
            (backup / 'apache.new.conf').write_text(config_after)
            (backup / 'apache.new.conf').chmod(0o600)
        saved = True
        for name, path in targets.items():
            atomic_copy(directory / name, path, expected_digest=manifest['files'][name])
        run(['/bin/systemctl', 'start', 'polradar-stats.service'])
        if os.path.samestat(previous_stat, checked_report(report, uid)):
            if timer != 'active':
                raise ValueError('Collector did not publish a new report')
            warmup = checked_warmup(marker, uid, previous_warmup)
        if change_config:
            atomic_copy(backup / 'apache.new.conf', INCLUDE)
            run(['/usr/sbin/apache2ctl', 'configtest'])
            run(['/bin/systemctl', 'reload', 'apache2'])
    except BaseException:
        if saved:
            try:
                run(['/bin/systemctl', 'stop', 'polradar-stats.service'])
                save_pending_report(pending, backup / 'failed-report.tmp', uid)
                for name, path in targets.items():
                    if name in absent:
                        path.unlink(missing_ok=True)
                    else:
                        atomic_copy(backup / name, path)
                atomic_copy(backup / 'report.json', report, previous_stat.st_mode & 0o777, previous_stat.st_uid, previous_stat.st_gid)
                if change_config and INCLUDE.read_text() != config_before:
                    atomic_copy(backup / 'apache.conf', INCLUDE)
                    run(['/usr/sbin/apache2ctl', 'configtest'])
                    run(['/bin/systemctl', 'reload', 'apache2'])
            except BaseException:
                resume_timer = False
                raise ValueError(f'Update stopped; rollback requires review; timer remains stopped. Backup: {backup}') from None
        raise ValueError(f'Update stopped; previous files retained/restored. Backup: {backup}') from None
    finally:
        if timer == 'active' and resume_timer:
            run(['/bin/systemctl', 'start', 'polradar-stats.timer'])
    result = {'updated': True, 'sourceCommit': manifest['sourceCommit'], 'reportUrl': 'https://polradar.fr/stats/',
              'backup': str(backup), 'reportReady': warmup is None,
              'nativeReady': (STATE / 'native' / 'goaccess.html').is_file()}
    if warmup is not None:
        result['warmup'] = warmup
    print(json.dumps(result))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Install or update the private Polradar GoAccess viewer')
    parser.add_argument('--update', action='store_true', help='Update reviewed viewer/collector files only; preserve authentication, logs and units')
    args = parser.parse_args()
    try:
        (update if args.update else install)(Path(__file__).resolve().parent)
    except Exception as error:
        raise SystemExit(f'Installation stopped: {error}') from None
