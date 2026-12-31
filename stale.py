import json,re,subprocess,os,collections,sys
R='/home/user/photo-e11/'; B='/tmp/claude-0/s/322906848813/scratchpad/speed/mv/'; fix='--fix' in sys.argv
m={}
for f in('doc','rest','e2e'): m.update(json.load(open(B+f+'.json')))
by=collections.defaultdict(list)
for a,b in m.items():
    p=a.split('/'); q=b.split('/')
    for k in range(2,len(p)): by['/'.join(p[-k:])].append('/'.join(q[-k-1:]))
now=[f for f in subprocess.check_output(['git','ls-files','-co','--exclude-standard'],cwd=R,text=True).split('\n') if f and os.path.exists(R+f)]
suffix=set()
for f in now:
    p=f.split('/')
    for k in range(2,len(p)+1): suffix.add('/'.join(p[-k:]))
c=collections.Counter(); amb=[]
for f in now:
    if not re.search(r'\.(md|json|yml|tsx?|mjs|sh)$',f) or 'lock' in f: continue
    s=open(R+f,encoding='utf8').read()
    def g(x):
        t=x[0]
        if t in suffix: return t
        h=set(by.get(t,()))
        if len(h)==1: c[f]+=1; return h.pop()
        if h: amb.append((f,t))
        return t
    s2=re.sub(r'(?<![\w./-])[\w-]+(?:/[\w.-]+)+\.tsx?\b',g,s)
    if fix and s2!=s: open(R+f,'w',encoding='utf8').write(s2)
print(sum(c.values()),len(c),c.most_common(8)); print('ambiguous',amb[:10])
