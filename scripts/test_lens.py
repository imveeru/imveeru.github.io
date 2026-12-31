import numpy as np
import moderngl as gl
import json
from math import log2,ceil
import sys
data=json.load(sys.stdin)
ctx=gl.create_standalone_context(backend='egl')
v=data['vertex']
def program(k):
 return ctx.program(vertex_shader=v if k=='main' else v.replace('vec2(p.x,1.-p.y)','p'),fragment_shader=data['fragments'][k])
def draw(p,to):
 to.use()
 ctx.vertex_array(p,[]).render(vertices=3)
def texture(size,unit,n=4,rgb=None,dtype='f2'):
 t=ctx.texture(size,n,rgb,dtype=dtype)
 t.repeat_x=t.repeat_y=False
 t.filter=(gl.LINEAR,gl.LINEAR)
 t.use(unit)
 return t
for key in data["fragments"]:
 program(key)
print(len(data["fragments"]), "shader programs compiled")
w,h=480,256
a=program('layer')
b=program('blur')
c=program('main')
rgb=np.zeros((h,w,3),np.uint8)
rgb[:,:240,0]=240
rgb[:,240:,2]=200
photo=texture((w,h),0,3,rgb.tobytes(),'f1')
photo.build_mipmaps()
d=np.zeros((h,w),np.uint8)
d[:,:240]=255
depth=texture((w,h),1,1,d.tobytes(),'f1')
t=ctx.texture3d((2,2,2),4);t.use(3)
a['photo']=0;a['depth']=1;a['boost']=0
b['planeImage']=7;b['blades']=9
for name,unit in [('photo',0),('depth',1),('lut',3),('sharpLayer',11),('backgroundLayer',5),('foregroundLayer',6)]:c[name]=unit
c['hasDepth']=1
r=18
c['optics']=(r,0,0,0);c['aspect']=(w/h,1)
for focus in [0,1]:
 c['focus']=(0,0,focus,0)
 bg,fg,sharp=[texture((w//2,h//2),u) for u in [5,6,11]]
 a['weights']=(focus,r,0,0);a['texel']=(2/w,2/h)
 draw(a,ctx.framebuffer([sharp]))
 sharp.build_mipmaps()
 for side,tgt in enumerate([bg,fg]):
  f=ctx.framebuffer([tgt]);f.clear()
  for band in range(1,ceil(log2(1+r*(1-focus if side else focus)))+1):
   radius=2**band-1;scale=max(2,min(16,radius/4))
   sw,sh=ceil(w/scale),ceil(h/scale)
   bins=texture((sw,sh),7)
   a['weights']=(focus,r,band*(1 if side else -1),max(0,log2(scale)-1))
   a['texel']=(1/sw,1/sh)
   draw(a,ctx.framebuffer([bins]))
   b['disk']=(radius/w,radius/h)
   ctx.enable(gl.BLEND);ctx.blend_func=(gl.ONE,gl.ONE);draw(b,f);ctx.disable(gl.BLEND)
  if not side:tgt.build_mipmaps()
 out=ctx.simple_framebuffer((w,h));draw(c,out)
 row=np.frombuffer(out.read(components=3),np.uint8).reshape(h,w,3)[128,:,0]
 print('Focus',focus,'boundary red values:',row[214:266:2])
 if focus==0:
  assert (row[235:245]>50).all() and (row[235:245]<230).all()
  assert np.max(abs(np.diff(row.astype(int))))<28
 else: assert row[239]>235 and row[240]<4

# Exercise the actual selection shader on neighboring reds, protected orange,
# selected blue, and protected dark red. The diagnostic mask is preview only.
sel = program('Color select')
palette = np.array(data['colors'], np.uint8)
source = texture((4,1),8,3,palette.tobytes(),'f1')
sel['src']=8
sel['first']=(1,.6,.35,0)
sel['second']=(0,.6,0,0)
sel['amount']=1.
sel['sampleCount']=4
examples=np.zeros((16,4),np.float32)
examples[:4]=np.array(data['examples'])
sel['examples'].write(examples.tobytes())
sel['showSelection']=1
out=ctx.simple_framebuffer((4,1))
def selection_result():
 draw(sel,out)
 return np.frombuffer(out.read(components=3),np.uint8).reshape(4,3)
mask=selection_result()
assert np.array_equal(mask[:,0],[255,0,255,0]), mask
sel['showSelection']=0
adjusted=selection_result()
assert np.array_equal(adjusted[1::2],palette[1::2]),adjusted
assert np.all(adjusted[::2].astype(float).mean(1)>palette[::2].mean(1)+15),adjusted
sel['sampleCount']=0
assert np.array_equal(selection_result(),palette)
print('KNN sample mask, protection, graded output and empty selection passed')

# Check the transfer matrix in the full photo shader. A cross term moves
# the red-green coordinate with lightness, even with tone matching off.
test_photo=texture((4,1),0,3,palette.tobytes(),'f1')
c['hasDepth']=0
c['matching']=(1,0,0,0)
matrices=np.tile(np.eye(3,dtype=np.float32),(9,1,1))
c['transforms'].write(matrices.tobytes())
draw(c,out)
identity=np.frombuffer(out.read(components=3),np.uint8).reshape(4,3)
assert np.max(abs(identity.astype(int)-palette))<=1,identity
matrices[:,0,1]=.14
c['transforms'].write(matrices.tobytes())
draw(c,out)
shifted=np.frombuffer(out.read(components=3),np.uint8).reshape(4,3)
assert (shifted[:,0]>identity[:,0]).all(),shifted
print('Color transfer identity and lightness-dependent chroma passed')

# Alternate skin and background pixels. Both PCA and film color must
# preserve protected pixels while still changing the others.
skin=texture((4,1),13,1,np.array([255,0,255,0],np.uint8).tobytes(),'f1')
c['skinMap']=13
c['protection']=1.
draw(c,out)
protected=np.frombuffer(out.read(components=3),np.uint8).reshape(4,3)
assert np.array_equal(protected[::2],identity[::2]),protected
assert np.array_equal(protected[1::2],shifted[1::2]),protected
c['matching']=(0,0,0,0)
c['film']=(0,0,1,0)
t.write(bytes(32))
draw(c,out)
graded=np.frombuffer(out.read(components=3),np.uint8).reshape(4,3)
assert np.array_equal(graded[::2],identity[::2]),graded
assert not graded[1::2].any(),graded
print('Skin protection passed for PCA and film color')

cmap=program('Color map')
cmap['src']=8
cmap['amount']=1.
cmap['clusters']=4
centers=np.zeros((9,3),np.float32)
centers[:4]=examples[:4,:3]
cmap['centroids'].write(centers.tobytes())
shifts=np.zeros_like(centers)
shifts[0,0]=1/3
cmap['shifts'].write(shifts.tobytes())
draw(cmap,out)
result=np.frombuffer(out.read(components=3),np.uint8).reshape(4,3)
assert result[0,1]>180 and result[0,0]<90,result
assert np.max(abs(result[1:].astype(int)-palette[1:]))<=1,result
print('Cluster hue shift and neighboring color isolation passed')

# Render depth-dependent edits in the production shader and verify both planes.
w,h=128,64
test_rgb=np.full((h,w,3),90,np.uint8)
test_rgb[:,:,0]=128
test_rgb[:,:,2]=68
test_rgb[:,::2,:]+=16
source=texture((w,h),0,3,test_rgb.tobytes(),'f1')
z=np.zeros((h,w),np.uint8)
z[:,w//2:]=255
guide=texture((w,h),1,1,z.tobytes(),'f1')
curves=texture((256,2),14,4,None,'f4')
curves.filter=(gl.NEAREST,gl.NEAREST)
cloud=texture((w,h),4,4,bytes([160,170,160,175])*(w*h),'f1')
c['depthCurves']=14
c['cloud']=4
c['hasDepth']=1
c['aspect']=(2,1)
c['protection']=0
c['film']=(0,0,0,0)
c['optics']=(0,0,0,0)
c['emulsion']=(1,1,1,0)
out=ctx.simple_framebuffer((w,h))
def frame():
 draw(c,out)
 return np.frombuffer(out.read(components=3),np.uint8).reshape(h,w,3).astype(float)
baseline=frame()
assert np.max(abs(baseline-test_rgb))<=1
c['useCurves']=1
for i in range(7):
 table=np.zeros((2,256,4),np.float32)
 table[i//4,:,i%4]=np.linspace(0,.8,256)
 curves.write(table.tobytes())
 c['film']=(0,0,0,int(i==5))
 graded=frame()
 assert np.max(abs(graded[:,:60]-baseline[:,:60]))<2,i
 assert np.max(abs(graded[:,68:]-baseline[:,68:]))>3,i
c['useCurves']=0
c['film']=(0,0,0,0)
assert np.array_equal(frame(),baseline)
print('All seven depth curves isolate near from far and reset cleanly')
c['lamp']=(.8,.5,.35,.95)
c['lightTint']=(1.55,.58,.11)
c['lighting']=(.4,.82,.45,-.3)
lit=frame()
assert lit[:,100,0].mean()>baseline[:,100,0].mean()+30
assert lit[:,100,0].mean()>lit[:,22,0].mean()+35
assert lit[:,100,0].mean()-baseline[:,100,0].mean()>lit[:,100,2].mean()-baseline[:,100,2].mean()
c['lamp']=(0,0,0,0)
assert np.array_equal(frame(),baseline)
print('Light position, falloff, warm tint and reset passed')
test_rgb[:,:,0]=np.arange(w)*2
source.write(test_rgb.tobytes())
baseline=frame()
c['viewInverse'].write(np.eye(3,dtype=np.float32).tobytes())
c['viewScale']=(1,.5,1)
c['movement']=(.07,0,0,.5)
c['useView']=1
warped=frame()
assert warped[10,20,0]<baseline[10,20,0]-6
assert warped[10,110,0]>baseline[10,110,0]+6
c['useView']=0
assert np.array_equal(frame(),baseline)
print('Depth camera parallax and reset passed')

# A floating-point ramp narrower than one 8-bit step must survive upload and
# sampling. The steep diagnostic curve magnifies contrast for framebuffer readback.
z=np.tile(np.linspace(.5001,.5018,w,dtype=np.float32),(h,1))
guide=texture((w,h),1,1,z.tobytes(),'f4')
wall=np.full((h,w,3),100,np.uint8)
source.write(wall.tobytes())
table=np.zeros((2,256,4),np.float32)
table[0,127,0]=-.75
table[0,128,0]=.75
curves.write(table.tobytes())
c['useCurves']=1
ramp=frame()[h//2,:,0]
assert len(np.unique(ramp))>34 and (np.diff(ramp)>=0).all(),ramp
c['useCurves']=0
print('Sub-byte depth ramp retained by photo shader')
z[:]=.2
z[:,54:70]=.95
guide.write(z.tobytes())
c['lamp']=(.19,.5,.13,1.1)
c['lightTint']=(0.,.1,1.)
c['lighting']=(.2,.45,0.,0.)
unshadowed=frame()
c['lighting']=(.2,.45,1.,0.)
shadowed=frame()
assert np.max(abs(unshadowed[:,0:38]-shadowed[:,0:38]))<=1
assert np.mean(unshadowed[:,74:90,2]-shadowed[:,74:90,2])>5
assert np.max(abs(shadowed[:,:,0]-100))<2
c['lighting']=(.2,.45,0.,0.)
c['lightShape']=(.9,0.)
spot=frame()
assert spot[32,24,2]>135 and abs(spot[32,44,2]-100)<3
c['lightShape']=(.9,1.)
assert np.max(frame()[:,:,2]-spot[:,:,2])>2
print('Light color, spot focus, highlight control and occlusion passed')

# Exercise every 8-bit code. Identity must remain exact, including near black.
tone = program('Curves')
tone['src']=8
tone['overlay']=9
tone['amount']=1.
ramp=np.arange(256,dtype=np.uint8)
pixels=np.stack([ramp,np.roll(ramp,85),ramp[::-1]],axis=1)
original=texture((256,1),8,3,pixels.tobytes(),'f1')
rows=np.tile(ramp,(5,1))
lut=texture((256,5),9,1,rows.tobytes(),'f1')
out=ctx.simple_framebuffer((256,1))
def apply_curve():
 draw(tone,out)
 return np.frombuffer(out.read(components=3),np.uint8).reshape(256,3)
result=apply_curve()
assert np.array_equal(result,pixels),(result[:10],np.max(abs(result.astype(int)-pixels)),np.sum(result!=pixels))
rows[1]=255-ramp
lut.write(rows.tobytes())
pixels[:,0]=255-ramp
result=apply_curve()
assert np.array_equal(result,pixels),(result[:10],np.max(abs(result.astype(int)-pixels)),np.sum(result!=pixels))
print('Tone curve identity and isolated red adjustment passed for all 256 codes')
