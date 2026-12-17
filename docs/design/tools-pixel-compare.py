import numpy as np
from PIL import Image
D='docs/design/shots/2026-12-17/'
pairs={'pc':('main-pc-1440x900@2x-2880x1800.png','board-main-pc-1440x900.png'),
       'mobile':('main-mobile-390x844@2x-780x1688.png','board-main-mobile-390x844.png')}
for k,(s,b) in pairs.items():
    B=Image.open(D+b).convert('RGBA'); bg=Image.new('RGBA',B.size,(255,255,255,255)); B=Image.alpha_composite(bg,B).convert('RGB')
    S=Image.open(D+s).convert('RGB').resize(B.size,Image.LANCZOS)
    a=np.asarray(S).astype(int); c=np.asarray(B).astype(int)
    d=np.abs(a-c).max(axis=2)
    out={t:round(100*(d>t).mean(),2) for t in (0,8,16,32)}
    print(k,B.size,out,'mean abs',round(np.abs(a-c).mean(),2))
    m=(d>16)
    vis=np.asarray(S).copy()//2+127
    vis[m]=[255,0,0]
    Image.fromarray(vis.astype('uint8')).save(D+f'diff-{k}.png')
    # side by side
    sb=Image.new('RGB',(B.width*2+10,B.height),'white'); sb.paste(S,(0,0)); sb.paste(B,(B.width+10,0)); sb.save(D+f'side-{k}.png')
