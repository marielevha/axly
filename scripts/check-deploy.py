# Python 3 + Bash; all system/network/database commands are mocked.
from pathlib import Path
import subprocess, tempfile, shutil, os, json
root=Path(__file__).resolve().parent.parent
bash=shutil.which('bash') or str(Path(os.environ.get('LOCALAPPDATA', ''))/'Programs/Git/bin/bash.exe')
source=(root/'scripts/deploy.sh').read_text().replace("[[ $EUID -eq 0 ]] || die 'Run with sudo.'",':').replace('exec 9>/var/lock/axly-deploy.lock','exec 9>"$APP_DIR/lock"').replace('{1..30}', '{1..2}')
preamble=r'''
set -e
export AXLY_APP_DIR="$PWD/app" AXLY_BACKUP_DIR="$PWD/backups" AXLY_LOG_DIR="$PWD/logs" AXLY_DEPLOY_PRIVATE_COPY=1
mkdir -p app/.git app/scripts app/.data app/db/migrations
printf 'ORIGINAL=1\nRESEND_API_KEY=deployment-secret-fixture-123456\n' > app/.env
cp "$HELPERS"/deploy-*.cjs app/scripts/
cp "$HELPERS"/mail-worker.cjs app/scripts/
sudo() {
 shift 4; shift
 while [[ "$1" == *=* ]]; do shift; done
 echo "$*" >> "$TRACE"
 case "$1" in
 git) case "$2" in
 branch) echo main;;
 status) [[ "$SCENARIO" != dirty ]] || echo ' M custom.ts';;
 rev-parse) if [[ "$SCENARIO" == skipped ]]; then echo aaaaaaa; else [[ "$3" != HEAD ]] && echo bbbbbbb || echo aaaaaaa; fi;;
 *) return 0;; esac;;
 npm)
 if [[ "$2 $3" == 'run build' ]]; then printf 'compiler output: deployment-secret-fixture-123456\n'; printf 'compiler diagnostics\n' >&2; fi
 if [[ "$2 $3 ${4:-}" == 'run -s db:migrate' && "$SCENARIO" == migration-fail && ! -f "$MARKER" ]]; then touch "$MARKER"; return 1; fi
 if [[ "$2 $3" == 'run build' && "$SCENARIO" == build-fail && ! -f "$MARKER" ]]; then touch "$MARKER"; return 1; fi
 if [[ "$2 $3" == 'run -s' && "$4" == mail:setup ]]; then echo CHANGED=1 >> .env; fi
 return 0;;
 test) command test "${@:2}";;
 *) return 0;; esac
}
node() {
 if [[ "$1" == *deploy-log.cjs ]]; then command "$REAL_NODE" "$@"; return; fi
 echo "node $(basename "$1") ${*:2}" >> "$TRACE"
 case "$(basename "$1")" in
 deploy-check.cjs) case "$2" in
 database-name) echo axly;;
 database-identity) echo identity;;
 health-port) echo 3100;;
 health) [[ "$SCENARIO" != unhealthy || -f "$MARKER" ]];; esac;;
 deploy-gate.cjs)
 if [[ "$2" == on ]]; then touch "$GATE"; fi
 if [[ "$2" == assert ]]; then test -f "$GATE"; return; fi
 if [[ "$2" == off ]]; then rm -f "$GATE"; fi;;
 deploy-db.cjs)
 case "$2" in
 snapshot) echo '{}' > "$3";;
 down) [[ "$SCENARIO" != down-fail && "$SCENARIO" != both-fail ]];;
 verify) [[ "$SCENARIO" != bad-down || -f "$RESTORED" ]];; esac;;
 deploy-fingerprint.cjs) cat >/dev/null; echo fingerprint;;
 esac
}
systemctl() {
 echo "systemctl $*" >> "$TRACE"
 if [[ "$1 $2" == 'restart axly-mail-worker' && "$SCENARIO" == worker-fail && ! -f "$MARKER" ]]; then touch "$MARKER"; return 1; fi
 if [[ "$1" == restart && "$2" == axly && ( "$SCENARIO" == restart-fail || "$SCENARIO" == down-fail || "$SCENARIO" == both-fail || "$SCENARIO" == bad-down ) && ! -f "$MARKER" ]]; then touch "$MARKER"; return 1; fi
 if [[ "$1" == stop && "$2" == axly && "$SCENARIO" == unhealthy ]]; then touch "$MARKER"; fi
 return 0
}
# psql receives SQL over stdin; inspect it, rather than shell command arguments.
docker() {
 echo "docker $*" >> "$TRACE"
 case "$*" in
 *psql*) local sql; sql="$(cat)"; if [[ "$sql" == *pg_stat_activity* ]]; then echo 0; else [[ "$SCENARIO" == mismatch ]] && echo wrong || echo identity; fi;;
 *pg_dump*) [[ "$SCENARIO" != backup-fail ]] || return 1; echo archive;;
 *pg_restore*--list*) cat >/dev/null;;
 *pg_restore*--clean*) cat >/dev/null; [[ "$SCENARIO" != both-fail ]] || return 1; touch "$RESTORED";;
 esac
}
ss() { echo 'LISTEN 0 511 127.0.0.1:3100 0.0.0.0:*'; }
flock() { :; }
id() { echo axly; }
npm() { :; }
chown() { :; }
curl() { echo 200; }
sleep() { :; }
export -f sudo systemctl docker chown curl sleep node npm flock id ss
bash "$DEPLOY_SCRIPT"
'''
scenarios=['success','skipped','dirty','mismatch','backup-fail','migration-fail','build-fail','restart-fail','worker-fail','down-fail','bad-down','both-fail']
for scenario in scenarios:
 with tempfile.TemporaryDirectory(prefix='axly-deploy-test-') as d:
  d=Path(d); (d/'deploy.sh').write_text(source); (d/'harness.sh').write_text(preamble)
  def posix(p): return str(p).replace('\\','/')
  real_node=shutil.which('node') or str(root/'.tools/node-v22.23.5-win-x64/node.exe')
  env=dict(os.environ,REAL_NODE=real_node,SCENARIO=scenario,TRACE=posix(d/'trace'),MARKER=posix(d/'marker'),GATE=posix(d/'gate'),RESTORED=posix(d/'restored'),DEPLOY_SCRIPT=posix(d/'deploy.sh'),HELPERS=posix(root/'scripts'))
  result=subprocess.run([bash,str(d/'harness.sh')],cwd=d,env=env,capture_output=True,text=True,timeout=60)
  trace=(d/'trace').read_text() if (d/'trace').exists() else ''
  assert (result.returncode==0)==(scenario in ['success','skipped']),(scenario,result.stdout,result.stderr,trace)
  runs=list((d/'logs').glob('deploy-*')); assert len(runs)==1
  summary=json.loads((runs[0]/'summary.json').read_text(encoding='utf-8'))
  expected='success' if scenario=='success' else 'skipped' if scenario=='skipped' else 'recovery_failed' if scenario=='both-fail' else 'failed' if scenario in ['dirty','mismatch'] else 'rolled_back'
  assert summary['status']==expected,(scenario,summary,result.stdout,result.stderr)
  assert summary['exitCode']==result.returncode
  assert summary['finishedAt'] and summary['durationSeconds']>=0
  events=[json.loads(line) for line in (runs[0]/'events.jsonl').read_text(encoding='utf-8').splitlines()]
  assert sum(event['event']=='deployment-finished' for event in events)==1
  assert (runs[0]/'deployment.log').is_file()
  for log in list(runs[0].rglob('*.log'))+[runs[0]/'summary.json',runs[0]/'events.jsonl']:
   assert 'deployment-secret-fixture-123456' not in log.read_text(encoding='utf-8'),(scenario,log)
  assert 'deployment-secret-fixture-123456' not in result.stdout
  if scenario in ['dirty','mismatch']: assert 'systemctl stop' not in trace
  if scenario in ['backup-fail','migration-fail','build-fail','restart-fail','worker-fail','down-fail','bad-down']:
   assert 'git reset --hard aaaaaaa' in trace,(scenario,result.stdout,result.stderr,trace)
   assert (d/'app/.env').read_text()=='ORIGINAL=1\nRESEND_API_KEY=deployment-secret-fixture-123456\n'
   assert not (d/'gate').exists(),(scenario,result.stdout,result.stderr,trace)
  if scenario in ['down-fail','bad-down']:
   assert '--clean --if-exists --create --exit-on-error' in trace
   assert (d/'restored').exists()
  if scenario=='both-fail':
   assert (d/'gate').exists()
   assert 'git reset --hard' not in trace
   assert trace.rfind('systemctl stop')>trace.rfind('systemctl restart')
  if scenario=='success':
   assert trace.index('deploy-gate.cjs on')<trace.index('systemctl stop')<trace.index('pg_dump')<trace.index('npm ci')<trace.index('systemctl restart axly')<trace.index('systemctl restart axly-mail-worker')<trace.index('deploy-gate.cjs off')
  if scenario=='build-fail': assert 'Database restored using inverse migrations' in result.stdout,(result.stdout,result.stderr,trace)
  print('PASS',scenario,flush=True)
