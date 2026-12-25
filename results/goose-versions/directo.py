# Sin Canario: segunda forma de mirar, solo sessions.db
import subprocess,os,tempfile,sqlite3,secrets,glob,sys
url=open(sys.argv[1]).read()
for v,b in (('1.12.0','v/1.12.0/goose'),('1.13.0','v/1.13.0/goose'),('1.64.0','bin/goose')):
  for op in (['--no-session'],[],['--no-session']):
    h=tempfile.mkdtemp(dir='extra'); h=os.path.abspath(h); w='MARCA-'+secrets.token_hex(5)
    e={'PATH':'/usr/bin:/bin','HOME':h,'GOOSE_PROVIDER':'openai','GOOSE_MODEL':'stub','OPENAI_HOST':url,'OPENAI_API_KEY':'not-a-key','GOOSE_DISABLE_KEYRING':'true'}
    p=subprocess.run([os.path.abspath(b),'run',*op,'-t','Say hello. '+w],env=e,cwd=h,capture_output=True,text=True,stdin=subprocess.DEVNULL)
    db=glob.glob(h+'/.local/share/goose/sessions/sessions.db'); r='no existe sessions.db'
    if db:
        c=sqlite3.connect('file:'+db[0]+'?mode=ro',uri=True); cols=[x[1] for x in c.execute('pragma table_info(sessions)')]
        r='filas con la marca: %d'%c.execute("select count(*) from messages where content_json like ?",('%'+w+'%',)).fetchone()[0]
        if 'session_type' in cols: r+=' · tipo '+str(c.execute('select session_type from sessions').fetchall())
    print(v,' '.join(op) or '(sin opcion)','· codigo',p.returncode,'·',r)
