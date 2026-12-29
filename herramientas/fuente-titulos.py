# Uso: npm pack @fontsource/league-spartan, dejar acá league-spartan-latin-800-normal.woff2 y correr con python (pip install fonttools brotli skia-pathops).
# League Spartan 800 (OFL) con los cortes del logo en N, Ñ y X
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.cu2quPen import Cu2QuPen
import pathops, math, sys
f=TTFont('league-spartan-latin-800-normal.woff2')
c=f.getBestCmap(); gs=f.getGlyphSet(); G=96
def tira(p,q,w,lado):
    dx,dy=q[0]-p[0],q[1]-p[1];L=math.hypot(dx,dy);ux,uy=dx/L,dy/L;nx,ny=(-uy*lado,ux*lado);e=900
    a=(p[0]-ux*0,p[1]-uy*0);b=(q[0]+ux*e,q[1]+uy*e);a=(a[0]-ux*(e if tira.ext else 0),a[1]-uy*(e if tira.ext else 0))
    return [a,b,(b[0]+nx*w,b[1]+ny*w),(a[0]+nx*w,a[1]+ny*w)]
tira.ext=False
def cortar(n,pol):
    P=pathops.Path();gs[n].draw(P.getPen(glyphSet=gs))
    T=pathops.Path();t=T.getPen();t.moveTo(pol[0]);[t.lineTo(x) for x in pol[1:]];t.closePath()
    R=pathops.op(P,T,pathops.PathOp.DIFFERENCE);pen=TTGlyphPen(None);R.draw(Cu2QuPen(pen,1.0));w=f['hmtx'][n]
    g=pen.glyph();f['glyf'][n]=g;g.recalcBounds(f['glyf']);f['hmtx'][n]=(w[0],g.xMin)
# N del logo: el palo derecho queda suelto, con la punta cortada en diagonal
def ene(pen):
    for pol in ([(72,0),(72,1320),(432,1320),(1392,390),(1392,0),(1262,0),(412,850),(412,0)],[(1052,825),(1052,1320),(1392,1320),(1392,496)]):
        pen.moveTo(pol[0]);[pen.lineTo(x) for x in pol[1:]];pen.closePath()
for ch in 'NÑ':
    n=c[ord(ch)];pen=TTGlyphPen(None);ene(pen)
    if ch=='Ñ':
        r=DecomposingRecordingPen(gs);gs[n].draw(r);v=[];
        for op,a in r.value:
            v.append((op,a))
            if op in('closePath','endPath'):
                if min(y for _,a in v for x,y in a)>1330: [getattr(pen,o)(*[(x+30,y) for x,y in a]) for o,a in v]
                v=[]
    g=pen.glyph();f['glyf'][n]=g;g.recalcBounds(f['glyf']);f['hmtx'][n]=(1464,g.xMin)
tira.ext=True
# X: el brazo de arriba a la izquierda queda suelto
p,q=(476,710),(706,978)
def media():
    dx,dy=q[0]-p[0],q[1]-p[1];L=math.hypot(dx,dy);ux,uy=dx/L,dy/L;nx,ny=-uy,ux
    a=(p[0]-ux*300,p[1]-uy*300);b=(q[0]+ux*300,q[1]+uy*300)
    return [a,b,(b[0]+nx*G,b[1]+ny*G),(a[0]+nx*G,a[1]+ny*G)]
cortar(c[ord('X')],media())
f['head'].unitsPerEm=2500;f['hhea'].ascent=2112;f['hhea'].descent=-822;f['hhea'].lineGap=0;o=f['OS/2'];o.sTypoAscender=2112;o.sTypoDescender=-822;o.sTypoLineGap=0;o.usWinAscent=2112;o.usWinDescent=822
for r in f['name'].names:
    if r.nameID in(1,3,4,6,16): r.string='NexoTitulos' if r.nameID==6 else 'Nexo Titulos'
f.flavor='woff2';f.save('nexo-titulos.woff2')
# Segunda letra, solo N y Ñ, con la astilla verde del logo (COLR v0): va en los títulos grandes
from fontTools import subset
from fontTools.colorLib.builder import buildCOLR,buildCPAL
s=subset.Subsetter(subset.Options(layout_features=[]));s.populate(unicodes=[0x4e,0xd1]);s.subset(f)
c=f.getBestCmap();ord_=f.getGlyphOrder()[:]
for n,pol in(('base.N',None),('base.Ntilde',None),('astilla',[(412,728),(1128,0),(890,0)])):
    if pol: p=TTGlyphPen(None);p.moveTo(pol[0]);[p.lineTo(x) for x in pol[1:]];p.closePath();g=p.glyph()
    else:
        import copy;g=copy.deepcopy(f['glyf'][c[ord('N' if n=='base.N' else 'Ñ')]])
    ord_.append(n);f.setGlyphOrder(ord_[:]);f['glyf'].glyphs[n]=g;f['glyf'].glyphOrder=ord_[:];g.recalcBounds(f['glyf']);f['hmtx'][n]=(1464,g.xMin)
f['maxp'].numGlyphs=len(ord_)
f['COLR']=buildCOLR({c[ord('N')]:[('base.N',0xFFFF),('astilla',0)],c[ord('Ñ')]:[('base.Ntilde',0xFFFF),('astilla',0)]},version=0)
f['CPAL']=buildCPAL([[(0x63/255,0xbd/255,0x0c/255,1)]])
f.save('nexo-n.woff2')
