"""Makes the files that the app tests work on, in target/demo.

    demo.py files [many] [inside] [pockets]
    demo.py database [pockets]        once Sorty has made its database
"""
import math
import os
import random
import shutil
import sqlite3
import struct
import subprocess
import sys
import time
import wave

root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'target', 'demo'))
d = root + r'\Demo Downloads'


def files():
    from PIL import Image, ImageDraw, ImageFilter

    shutil.rmtree(root, ignore_errors=True)
    for folder in (d + r'\Receipts', root + r'\Invoices', root + r'\data'):
        os.makedirs(folder)
    random.seed(4)
    def photo(name,w,h,c1,c2,q=90):
        im=Image.new('RGB',(64,64)); px=im.load()
        for y in range(64):
            for x in range(64):
                t=(x+y)/126; px[x,y]=tuple(int(a*(1-t)+b*t) for a,b in zip(c1,c2))
        im=im.resize((w,h)); dr=ImageDraw.Draw(im)
        for i in range(14):
            r=random.randint(w//30,w//6); x,y=random.randint(0,w),random.randint(0,h); dr.ellipse((x-r,y-r,x+r,y+r),fill=tuple(random.randint(40,230) for _ in range(3)))
        im.filter(ImageFilter.GaussianBlur(w//400)).save(os.path.join(d,name),quality=q)
    photo('Beach walk.jpg',4032,3024,(250,190,120),(40,90,160)); photo('Tall screenshot.png',900,2400,(240,240,245),(190,200,220)); photo('Icon idea.webp',512,512,(20,20,40),(120,60,200))
    fonts=[]
    pages=[]
    for i in range(60):
        im=Image.new('RGB',(1240,1754),'white'); dr=ImageDraw.Draw(im); dr.text((120,120),f'Annual report, page {i+1}',fill='black',font_size=60)
        for l in range(28): dr.rectangle((120,260+l*48,120+random.randint(700,1000),276+l*48),fill=(205,208,214))
        pages.append(im)
    pages[0].save(d+r'\Annual report 2026.pdf',save_all=True,append_images=pages[1:]); pages[3].save(d+r'\Receipts\Receipt 0412.pdf')
    open(d+r'\Broken.pdf','wb').write(b'%PDF-1.7 not really'); open(d+r'\Broken photo.jpg','wb').write(b'nope')
    open(d+r'\notes.md','w',encoding='utf8').write('# Packing list\n\n- Passport\n- Charger\n'+'\n'.join(f'- Item {i}' for i in range(80)))
    open(d+r'\page.html','w').write('<script>window.top.document.title="HACKED";fetch("http://example.com")</script><h1>Hello</h1>')
    open(d+r'\drawing.svg','w').write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><script>window.top.document.title="HACKED"</script><rect width="400" height="300" rx="24" fill="#2b6cb0"/><circle cx="200" cy="150" r="80" fill="#fff"/></svg>')
    open(d+r'\setup.exe','wb').write(b'MZ'+bytes(500)); open(d+r'\Archive.zip','wb').write(b'PK\5\6'+bytes(18)); open(d+r'\empty.txt','w').close()
    open(d+'\\'+'A very long file name that goes on and on '*4+'final version.txt','w').write('long'); open(d+'\\invoice\u202egpj.txt','w',encoding='utf8').write('reversed'); open(d+'\\'+'שלום עולם מסמך.txt','w',encoding='utf8').write('שלום')
    w=wave.open(d+r'\Voice memo.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(22050); w.writeframes(b''.join(struct.pack('<h',int(6000*math.sin(i*.06))) for i in range(22050*6))); w.close()
    ff=shutil.which('ffmpeg')
    if ff: subprocess.run([ff,'-v','error','-f','lavfi','-i','testsrc2=s=1280x720:d=8','-pix_fmt','yuv420p',d+r'\Clip.mp4'])
    names=['Beach walk.jpg','Annual report 2026.pdf','Clip.mp4','notes.md','drawing.svg','Tall screenshot.png','page.html','Voice memo.wav','setup.exe','Icon idea.webp']
    now=time.time(); n=0
    for base,_,fs in os.walk(d):
        for f in fs: i=names.index(f) if f in names else 20+n; n+=1; os.utime(os.path.join(base,f),(now-3600*i,now-3600*i))


def many():
    """Copies, similar files and a folder with 1,500 files."""
    os.makedirs(d+r'\Trip\Day 1'); shutil.copy2(d+r'\Beach walk.jpg',d+r'\Trip\Beach walk (1).jpg'); shutil.copy2(d+r'\Beach walk.jpg',d+r'\Trip\Day 1\IMG_0001.jpg'); shutil.copy2(d+r'\Annual report 2026.pdf',d+r'\Trip\report copy.pdf')
    os.makedirs(d+r'\Archive')
    for i in range(1500):
        p=d+rf'\Archive\Scan {i}.txt'; open(p,'w').write(str(i)); t=time.time()-86400*60-i; os.utime(p,(t,t))
    for i in (1,2,3): shutil.copy2(d+r'\Receipts\Receipt 0412.pdf',d+rf'\Invoice {i}.pdf') if i==1 else open(d+rf'\Invoice {i}.pdf','wb').write(b'%PDF fake '+bytes([i]))


def inside():
    """Folders in folders, of different sizes, with a hidden file in one."""
    def w(p,n,b=b'x'):
        p=os.path.join(d,p); os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'wb').write(b*n)
    M=1<<20
    w('Projects\\Website\\index.html',4000); w('Projects\\Website\\assets\\hero.png',9*M); w('Projects\\Website\\assets\\logo.svg',5000); w('Projects\\notes.txt',900); w('Projects\\Game\\build.zip',34*M)
    w('Holiday photos\\beach 1.jpg',3*M); w('Holiday photos\\beach 2.jpg',4*M); w('Holiday photos\\beach 10.jpg',2*M)
    w('School\\essay.docx',80000); w('School\\Year 2\\maths.pdf',700000); w('Music\\song.mp3',6*M)
    os.makedirs(os.path.join(d,'Empty folder'),exist_ok=True)
    w('School\\.secret.txt',50000); os.system('attrib +h "'+os.path.join(d,'School','.secret.txt')+'"')


def database(with_pockets):
    encode = lambda path: ('\\\\?\\' + path).encode('utf-16-le')
    c = sqlite3.connect(root + r'\data\sorty.db')
    c.execute('INSERT INTO folders (path, include_subfolders, added_at) VALUES (?, 1, 1)', (encode(d),))
    names = ['Invoices'] + (['Photos', 'Paperwork'] if with_pockets else [])
    for used, name in enumerate(names):
        os.makedirs(os.path.join(root, name), exist_ok=True)
        c.execute('INSERT INTO destinations (path, last_used_at) VALUES (?, ?)', (encode(root + '\\' + name), used + 1))
    c.commit()


step, parts = sys.argv[1], sys.argv[2:]
if step == 'files':
    files()
    if 'many' in parts:
        many()
    if 'inside' in parts:
        inside()
else:
    database('pockets' in parts)
