// Keep the catalogue and snapshot fields queryable in SQLite. Only typed
// views and values that JSON would drop or round need a special encoding.
const views=new Map([
  Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,
  Uint32Array,Float32Array,Float64Array,BigInt64Array,BigUint64Array,DataView
].map(Type=>[Type.name,Type]))
if(typeof Float16Array!=='undefined')views.set('Float16Array',Float16Array)
const scalars=new Map([
  ['undefined',undefined],['NaN',NaN],['Infinity',Infinity],['-Infinity',-Infinity],['-0',-0]
])

function base64(view){
  // Subarrays may share a larger buffer. Save only their own bytes.
  const bytes=new Uint8Array(view.buffer,view.byteOffset,view.byteLength)
  if(bytes.toBase64)return bytes.toBase64()
  let raw=''
  for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(raw)
}

function unpack(text){
  if(typeof text!=='string')throw Error('Missing grid bytes')
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(text).buffer
  const raw=atob(text),bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  return bytes.buffer
}

export function encodeSave(data){
  return JSON.stringify(data,(_,v)=>{
    if(ArrayBuffer.isView(v)){
      const name=v.constructor.name
      if(!views.has(name))throw Error('Unsupported grid type')
      return {$array:name,base64:base64(v)}
    }
    if(v===undefined||typeof v==='number'&&!Number.isFinite(v))return {$scalar:String(v)}
    if(Object.is(v,-0))return {$scalar:'-0'}
    return v
  })
}

// A JSON.parse reviver returning undefined would delete optional fields
// such as the blade state on the heavy machine.
function decode(v){
  if(!v||typeof v!=='object')return v
  if('$array' in v){
    const Type=views.get(v.$array)
    if(!Type)throw Error('Unsupported grid type')
    return new Type(unpack(v.base64))
  }
  if('$scalar' in v){
    if(!scalars.has(v.$scalar))throw Error('Unsupported save value')
    return scalars.get(v.$scalar)
  }
  for(const key of Object.keys(v))v[key]=decode(v[key])
  return v
}

export function decodeSave(text){
  return decode(JSON.parse(text))
}
