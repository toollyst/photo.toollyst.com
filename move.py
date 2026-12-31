"""Moves source files into folders and rewrites every relative path to them.
   move.py <map.json> [--dry]   map: {"old/path.ts": "new/path.ts"} from the repo's root"""
import json,re,sys,os,subprocess
R='/home/user/photo-e11'; m=json.load(open(sys.argv[1])); dry='--dry' in sys.argv
files=subprocess.check_output(['git','ls-files','-co','--exclude-standard'],cwd=R,text=True).split('\n')
files=[f for f in files if f and os.path.exists(f'{R}/{f}')]
old=set(files)|set(m); EXT=('','.ts','.tsx','.mjs','.js','/index.ts','/index.tsx')
def new(p): return m.get(p,p)
code=[f for f in files if re.search(r'\.(tsx?|mjs|cjs)$',f)]
# any quoted relative path that is a file here
pat=re.compile(r'''(['"`])(\.\.?/[^'"`\s\n$]*)\1''')
n=0; edits={}
for f in code:
    s=open(f'{R}/{f}',encoding='utf8').read(); d=os.path.dirname(f); nd=os.path.dirname(new(f))
    def fix(g):
        global n
        q,p=g[1],g[2]; at=os.path.normpath(os.path.join(d,p))
        hit=next((at+e for e in EXT if at+e in old),None)
        if hit is None:
            if os.path.isdir(f'{R}/{at}') and d!=nd:
                r=os.path.relpath(at,nd); r=r if r.startswith('.') else './'+r
                if p.endswith('/') : r+='/'
                return q+r+q
            return g[0]
        t=new(hit); e=hit[len(at):]
        t=t[:len(t)-len(e)] if e else t
        r=os.path.relpath(t,nd); r=r if r.startswith('.') else './'+r
        if r==p or (t==at and nd==d): return g[0]
        n+=1; return q+r+q
    s2=pat.sub(fix,s)
    if s2!=s: edits[f]=s2
# full paths told in words and in configs
names=re.compile('|'.join(sorted((re.escape(a) for a in m),key=len,reverse=True)))
texts=[f for f in files if re.search(r'\.(md|json|yml|tsx?|mjs|sh)$',f) and 'pnpm-lock' not in f]
for f in texts:
    s=edits.get(f) or open(f'{R}/{f}',encoding='utf8').read()
    short={a.replace('packages/','',1):b.replace('packages/','',1) for a,b in m.items()} if f.endswith('.md') else {}
    s2=names.sub(lambda g:m[g[0]],s)
    if f.startswith('packages/') and f.endswith('package.json'):
        p=os.path.dirname(f)+'/'
        for a,b in m.items():
            if a.startswith(p): s2=s2.replace('"./'+a[len(p):]+'"','"./'+b[len(p):]+'"')
    if s2!=s: edits[f]=s2
print('moves',len(m),'paths rewritten',n,'in',len(edits),'files')
bad=[a for a in m if a not in files]+[b for a,b in m.items() if b in old and b not in m]
if bad: print('BAD',bad); sys.exit(1)
if dry: sys.exit()
for f,s in edits.items(): open(f'{R}/{f}','w',encoding='utf8').write(s)
for a,b in m.items():
    os.makedirs(os.path.dirname(f'{R}/{b}'),exist_ok=True); subprocess.check_call(['git','mv','-k',a,b],cwd=R)
    if os.path.exists(f'{R}/{a}'): os.rename(f'{R}/{a}',f'{R}/{b}')
