#!/usr/bin/env python3
"""Compile/run the production pure-Java inbox; never claim an Android APK/device.

Requires Java with jdk.compiler (or javac) and Node for the actual language
registry. Tests use synthetic text and temporary app-private-storage fixtures.
"""
from pathlib import Path
import argparse,hashlib,json,platform,shutil,subprocess,tempfile,time
ROOT=Path(__file__).resolve().parents[1]
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
 output=args.output.resolve();output.mkdir(parents=True,exist_ok=False)
 names=['android/app/src/main/java/app/nabu/learn/NabuCaptureInbox.java','tests/java/NabuCaptureInboxTest.java','tools/verify_android_capture_inbox.py','public/nabu-core.js']
 before={name:digest(ROOT/name) for name in names};commands=[];logs=[]
 receipt={'schemaVersion':1,'status':'failed','scope':'Production pure-Java state machine and independent JVM restart; synthetic atomic-storage adapter. No Android SDK build, AtomicFile device behavior, WebView, media, accessibility, signing or installed-client acceptance.','sourceFiles':before,'platform':platform.platform(),'nativeAndroidCompiled':False,'installedAndroidAccepted':False}
 try:
  java=shutil.which('java')
  if not java:raise RuntimeError('Java runtime and compiler module are required.')
  def run(command):
   commands.append(command);r=subprocess.run(command,cwd=ROOT,capture_output=True,text=True,timeout=60);logs.append('$ '+' '.join(command)+'\n'+r.stdout+r.stderr)
   if r.returncode:raise RuntimeError('Command failed; retained command log: '+str(r.returncode))
   return (r.stdout or r.stderr).strip()
  receipt['java']=run([java,'-version'])
  with tempfile.TemporaryDirectory(prefix='nabu-java-inbox-') as tmp:
   classes=Path(tmp)/'classes';classes.mkdir()
   run([java,'-m','jdk.compiler/com.sun.tools.javac.Main','-encoding','UTF-8','-d',str(classes),str(ROOT/names[0]),str(ROOT/names[1])])
   base=[java,'-cp',str(classes),'app.nabu.learn.NabuCaptureInboxTest']
   result=run(base);cases=[line[5:] for line in result.splitlines() if line.startswith('PASS ')]
   assert len(cases)==9,cases
   languages=run(base+['languages']).split(',')
   registry=json.loads(run(['node','--input-type=module','-e',"import {LANGUAGES} from './public/nabu-core.js'; console.log(JSON.stringify(LANGUAGES.map(x=>x[0])));"]))
   assert set(languages)==set(registry),'Capture fixture coverage differs from actual language registry.'
   inbox=Path(tmp)/'persistent-capture.bin';capture_id=run(base+['prepare-process',str(inbox)])
   assert inbox.exists()
   recovered=run(base+['recover-process',str(inbox),capture_id]);assert 'PASS independent-jvm' in recovered
   receipt.update(status='passed',pureJavaCompiled=True,checksPassed=len(cases)+1,checks=cases+['independent-jvm-restart-and-acknowledgement'],languages=registry,sourceUnchangedDuringRun=all(digest(ROOT/name)==sha for name,sha in before.items()))
   assert receipt['sourceUnchangedDuringRun']
 except Exception as error:receipt['failure']=str(error)
 receipt['commands']=commands
 (output/'commands.log').write_text('\n'.join(logs))
 (output/'results.json').write_text(json.dumps(receipt,indent=2)+'\n')
 print(json.dumps({'status':receipt['status'],'checksPassed':receipt.get('checksPassed',0),'installedAndroidAccepted':False}))
 return 0 if receipt['status']=='passed' else 1
if __name__=='__main__':raise SystemExit(main())
