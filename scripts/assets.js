import {readFileSync, writeFileSync, copyFileSync} from 'node:fs'
import {Resvg} from '@resvg/resvg-js'
for(const width of [192,512]){
 const svg=readFileSync('public/iris.svg','utf8').replace('viewBox="0 0 40 40"','viewBox="-5 -5 50 50"')
 writeFileSync('public/icon-'+width+'.png',new Resvg(svg,{fitTo:{mode:'width',value:width},background:'#19191b'}).render().asPng())
}
copyFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm','public/model/ort-wasm-simd-threaded.wasm')
copyFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs','public/model/ort-wasm-simd-threaded.mjs')
