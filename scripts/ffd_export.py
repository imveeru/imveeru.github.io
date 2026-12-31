# Convert the pinned DeepInv CPU float tensors to an ONNX convolution stack.
# Pixel unshuffle and shuffle are fused with tile packing in the browser.
import zipfile, pickle, collections, io, hashlib
import numpy as np
from onnx import helper as h, numpy_helper, TensorProto, save, checker
weights = open('ffdnet_color.pth','rb').read()
assert hashlib.sha256(weights).hexdigest()=='c831d4ca905638a2e3fd3a829a8df636def340052bdd542cb503c76d5df37a16'
z=zipfile.ZipFile(io.BytesIO(weights))
def tensor(key,offset,shape,stride,*args):
    a=np.frombuffer(z.read('ffdnet_color_converted/data/'+key),dtype='<f4').reshape(shape)
    assert offset==0 and tuple(x//4 for x in a.strides)==stride
    return a
class Tensors(pickle.Unpickler):
    def find_class(self,module,name):
        return {'collections.OrderedDict':collections.OrderedDict,'torch.FloatStorage':float,'torch._utils._rebuild_tensor_v2':tensor}[module+'.'+name]
    def persistent_load(self,pid):
        return pid[2]
params=Tensors(io.BytesIO(z.read('ffdnet_color_converted/data.pkl'))).load()
names=list(params)
assert len(names)==24
initializers=[numpy_helper.from_array(params[n],n) for n in names]
nodes=[]
prev='packed'
for i in range(12):
    assert names[i*2].endswith('weight')
    target='conv'+str(i) if i<11 else 'clean'
    nodes.append(h.make_node('Conv',[prev]+names[2*i:2*i+2],[target],kernel_shape=[3,3],pads=[1,1,1,1]))
    if i<11:
        prev='relu'+str(i)
        nodes.append(h.make_node('Relu',[target],[prev]))
def info(name,c):
    return h.make_tensor_value_info(name,TensorProto.FLOAT,[1,c,128,128])
model=h.make_model(h.make_graph(nodes,'FFDNet Color',[info('packed',16)],[info('clean',12)],initializers),opset_imports=[h.make_opsetid('',17)],ir_version=9)
checker.check_model(model)
save(model,'ffdnet.onnx')
