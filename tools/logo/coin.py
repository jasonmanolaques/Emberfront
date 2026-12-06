# The Ducat logo: a struck gold coin, beaded rim, a crowned shield in relief, a glint. Pixel art, 40x42.
# Run: python3 tools/logo/coin.py <out.svgfrag> <preview.png>  (needs Pillow); the rects go inside <svg class="logo" viewBox="0 0 40 42"> in index.html, and the favicon.
import math, sys
from PIL import Image
W,H=40,42
cx,cy,R=20,19.5,18.2
px={}
def ss(pred, need=8):
    m=set()
    for y in range(H):
        for x in range(W):
            n=sum(pred(x+(i+.5)/4,y+(j+.5)/4) for i in range(4) for j in range(4))
            if n>=need: m.add((x,y))
    return m
def shell(m): return {(x+dx,y+dy) for (x,y) in m for dx,dy in ((1,0),(-1,0),(0,1),(0,-1))}-m
INK='#2b1904'
face=ss(lambda x,y:(x-cx)**2+(y-cy)**2<=R*R)
edge=ss(lambda x,y:(x-cx)**2+(y-cy-2.6)**2<=R*R)-face   # the coin's thickness, seen a little from above
for p in shell(face|edge): px[p]=INK
for (x,y) in edge: px[(x,y)]='#8a540c' if (x-cx)>-6 else '#a8680f'
for (x,y) in edge:
    if (x+1,y) not in edge and (x,y) in edge and (x-cx)>8: px[(x,y)]='#6a3e08'
# the face: lit from the top left
def shade(x,y):
    d=((x-cx)*-0.7+(y-cy)*-0.7)/R
    return '#f7cb45' if d>0.55 else '#ecb52e' if d>0.12 else '#dba024' if d>-0.35 else '#c4861a'
for (x,y) in face: px[(x,y)]=shade(x+.5,y+.5)
# the rim: a dark groove, a ring of beads, a dark groove
r_in=R-3.6
for (x,y) in face:
    d=math.hypot(x+.5-cx,y+.5-cy)
    if r_in-0.6<d<=r_in+0.45: px[(x,y)]='#9a5f0c'
    elif d>r_in+0.45: px[(x,y)]='#b87a14' if ((x-cx)+(y-cy))>0 else '#d6981e'
    if d>R-0.9: px[(x,y)]='#c98614' if ((x-cx)+(y-cy))>0 else '#ffd95a'
N=26
for k in range(N):
    a=2*math.pi*k/N-math.pi/2; bx=cx+(R-2.0)*math.cos(a)-.5; by=cy+(R-2.0)*math.sin(a)-.5
    x,y=round(bx),round(by)
    lit=(math.cos(a)+math.sin(a))<0
    px[(x,y)]='#fff1b0' if lit else '#ffd23f'
    if (x+1,y+1) in face: px[(x+1,y+1)]='#a8680f'
# the crowned shield, in relief
def shield(x,y):
    if not (14<=x<=26 and 17.2<=y<=31.6): return False
    if y<=23.5: return True
    t=(y-23.5)/(31.6-23.5); half=6*math.sqrt(max(0,1-t*t))
    return abs(x-20)<=half
def crown(x,y):
    if 13<=x<=27 and 13<=y<=16: return True                       # the band
    for c,top in ((14.2,8.6),(20,6.6),(25.8,8.6)):                 # three points, the middle one tallest
        t=(y-top)/(13-top)
        if top<=y<=13.2 and abs(x-c)<=0.5+1.6*t: return True
    for c in (17.1,22.9):                                          # and two small ones between
        if 10.8<=y<=13.2 and abs(x-c)<=0.5+0.9*(y-10.8)/2.4: return True
    return False
def relief(m, base, hi, lo):
    for (x,y) in m: px[(x,y)]=base
    for (x,y) in m:
        if (x-1,y) not in m or (x,y-1) not in m: px[(x,y)]=hi
        if (x+1,y) not in m or (x,y+1) not in m: px[(x,y)]=lo
    for (x,y) in shell(m):
        if (x,y) in face and ((x-1,y) in m or (x,y-1) in m): px[(x,y)]='#9a5f0c'   # its cast shadow, down and right
sm=ss(shield); cm=ss(crown)
relief(sm,'#ffd95a','#fff1b0','#b0740f')
relief(cm,'#ffd95a','#fff1b0','#b0740f')
for x in (14,15,20,25,26):
    pass
for (x,y) in ((14,8),(20,6),(25,8)): px[(x,y)]='#fff7d6'   # the crown's tips catch the light
for x in range(14,27,3): px[(x,14)]='#c43a2a'                 # and jewels on its band
# the shield's charge: a cross, engraved
for y in range(19,29):
    for x in (19,20):
        if (x,y) in sm: px[(x,y)]='#d08a16' if x==20 else '#e6a522'
for x in range(15,26):
    for y in (21,22):
        if (x,y) in sm and x not in (19,20): px[(x,y)]='#d08a16' if y==22 else '#e6a522'
# the glint
for (x,y),c in (((8,6),'#ffffff'),((8,5),'#ffffff'),((8,7),'#ffffff'),((7,6),'#ffffff'),((9,6),'#ffffff'),((8,4),'#fff7d6'),((8,8),'#fff7d6'),((6,6),'#fff7d6'),((10,6),'#fff7d6'),((8,3),'#ffe27a'),((5,6),'#ffe27a')):
    px[(x,y)]=c
# out: SVG rects (runs along rows), and a big PNG to look at
rows=[]
for y in range(H):
    x=0
    while x<W:
        c=px.get((x,y))
        if not c: x+=1; continue
        e=x
        while e+1<W and px.get((e+1,y))==c: e+=1
        rows.append(f'<rect x="{x}" y="{y}" width="{e-x+1}" height="1" fill="{c}"/>'); x=e+1
svg=''.join(rows)
open(sys.argv[1],'w').write(svg)
im=Image.new('RGBA',(W,H),(0,0,0,0))
for (x,y),c in px.items():
    if 0<=x<W and 0<=y<H: im.putpixel((x,y),tuple(int(c[i:i+2],16) for i in (1,3,5))+(255,))
im.resize((W*10,H*10),Image.NEAREST).save(sys.argv[2])
print(len(rows),'rects')
