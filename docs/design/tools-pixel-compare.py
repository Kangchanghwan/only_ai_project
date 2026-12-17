import numpy as np
from PIL import Image
D='docs/design/shots/2026-12-17/'
pairs={'pc':('main-pc-1440x900@2x-2880x1800.png','board-main-pc-1440x900.png'),
       'mobile':('main-mobile-390x844@2x-780x1688.png','board-main-mobile-390x844.png')}
# 마스크(비교 제외) 영역: (x0,y0,x1,y1) 보드 PNG 기준 1x px. 아이콘·QR·아바타·로고 마크만.
MASKS={'pc':[(299,12,337,48),            # 로고 아이콘
             (320,86,346,112),(445,86,471,112),(594,86,620,112), # 와이파이·지구본·방 caret 아이콘
             (1088,82,1144,118),         # 프로필 아바타
             (605,327,827,548),          # QR
             (345,860,370,888),(440,858,490,890),(575,860,600,888),(630,860,655,888)], # 업로드·caret·클립보드·자물쇠 아이콘
       'mobile':[(14,14,40,40),(138,18,156,36),        # 와이파이·caret
             (46,435,64,453),(150,422,193,467),(213,435,230,454),(262,435,282,454), # 업로드·caret칸·클립보드·자물쇠
             (10,742,46,778),                          # 로고 아이콘
             (52,795,78,817),(178,797,204,819),(304,795,334,825)]} # 하단 탭 아이콘·프로필
for k,(s,b) in pairs.items():
    B=Image.open(D+b).convert('RGBA'); bg=Image.new('RGBA',B.size,(255,255,255,255)); B=Image.alpha_composite(bg,B).convert('RGB')
    S=Image.open(D+s).convert('RGB').resize(B.size,Image.LANCZOS)
    a=np.asarray(S).astype(int); c=np.asarray(B).astype(int)
    d=np.abs(a-c).max(axis=2)
    keep=np.ones(d.shape,bool)
    for x0,y0,x1,y1 in MASKS[k]: keep[y0:y1,x0:x1]=False
    Image.fromarray((keep*255).astype('uint8')).save(D+f'mask-{k}.png')
    dm=d[keep]
    print(k,'masked: >16',round(100*(dm>16).mean(),2),'>32',round(100*(dm>32).mean(),2),'mask px %',round(100*(~keep).mean(),2))
    out={t:round(100*(d>t).mean(),2) for t in (0,8,16,32)}
    print(k,B.size,out,'mean abs',round(np.abs(a-c).mean(),2))
    m=(d>16)&keep
    # 마스크 영역은 파랗게 표시
    vis=np.asarray(S).copy()//2+127
    vis[m]=[255,0,0]; vis[~keep]=[0,120,255]
    Image.fromarray(vis.astype('uint8')).save(D+f'diff-{k}.png')
    # side by side
    sb=Image.new('RGB',(B.width*2+10,B.height),'white'); sb.paste(S,(0,0)); sb.paste(B,(B.width+10,0)); sb.save(D+f'side-{k}.png')
