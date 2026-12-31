"""Make the Apple Depth Pro 2 S derivative portable to ORT Web 1.22.
Input is the pinned christianengel/DepthPro2-S-ONNX onnx/model_int8.onnx.
No training or re-quantization. Keep signed blockwise weights, express
MatMulNBits using standard operators so the WASM backend can fold constants.
"""
import hashlib, sys
from pathlib import Path
import onnx
from onnx import helper as h, numpy_helper as nh
import numpy as np

source = Path(sys.argv[1]).read_bytes()
assert hashlib.sha256(source).hexdigest() == 'ab1a3d0b680b39e18287e064c8e3a760152cdab99546659d7af8e9a7448d5858'
model = onnx.load_from_string(source)
graph = model.graph
weights = {t.name:t for t in graph.initializer}
nodes = []
for node in graph.node:
    if node.op_type != 'MatMulNBits':
        nodes.append(node)
        continue
    x, w, scales = node.input
    attrs = {a.name:a.i for a in node.attribute}
    assert attrs['bits']==8 and attrs['block_size']==32
    n,k = attrs['N'],attrs['K']
    q = nh.to_array(weights[w])
    assert q.shape == (n,k//32,32)
    signed=(q.astype(np.int16)-128).astype(np.int8)
    weights[w].CopyFrom(nh.from_array(signed,w))
    weights[scales].CopyFrom(nh.from_array(nh.to_array(weights[scales]).reshape(n,k//32,1),scales))
    graph.initializer.append(nh.from_array(np.array([n,k],np.int64),w+'shape'))
    nodes.extend([h.make_node('Cast',[w],[w+'fp'],to=1),
        h.make_node('Mul',[w+'fp',scales],[w+'scaled']),
        h.make_node('Reshape',[w+'scaled',w+'shape'],[w+'flat']),
        h.make_node('Transpose',[w+'flat'],[w+'weight'],perm=[1,0]),
        h.make_node('MatMul',[x,w+'weight'],list(node.output))])
del graph.node[:]
graph.node.extend(nodes)
onnx.checker.check_model(model)
out=model.SerializeToString()
for i,j in enumerate(range(0,len(out),13000000)):
    Path('public/model/dp2.part%02d'%i).write_bytes(out[j:j+13000000])
print(len(out),hashlib.sha256(out).hexdigest())
