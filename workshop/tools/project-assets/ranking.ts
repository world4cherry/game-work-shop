// Order only an already filtered inventory. Never convert a display hint into
// an admission, an installed asset, or a drivable part.
type Match={
  id:string,name:string,source:string,category:string,subcategory?:string,
  directory?:string,builtIn?:{id:string,tags:string[]}|null
}
export const words=(s:string)=>s.trim().toLowerCase().split(/\s+/).filter(Boolean)
export function matches(term:string,fields:(string|undefined)[]){
  const values=fields.map(s=>s?.toLowerCase()??'')
  return words(term).every(t=>values.some(v=>v.includes(t)))
}

export function workshopOrder<T extends Match>(hits:T[],term:string,canUse:(row:T)=>boolean):T[]{
  const exact=term.trim().toLowerCase()
  function score(row:T){
    if(row.id.toLowerCase()===exact||row.builtIn?.id.toLowerCase()===exact)return 0
    if(matches(term,[row.name]))return 1
    if(matches(term,[row.directory,...row.builtIn?.tags??[]]))return 2
    if(matches(term,[row.category,row.subcategory]))return 3
    return 4
  }
  // Equal relevance: take one hit per source before showing more variants.
  // Local and approved downloads share a tier. Sort the entire result before
  // slicing pages, so catalog order and page boundaries cannot hide a source.
  // Substrings alone also match accessories or unrelated compound words.
  // Prefer corroboration by the fine category, not vendor or installation.
  const ranked=hits.map(row=>({
    row,tier:score(row)*2+Number(!canUse(row)),ordinal:0,
    indirect:Number(row.name.trim().toLowerCase()!==exact&&!matches(term,[row.subcategory]))
  }))
  ranked.sort((a,b)=>a.indirect-b.indirect||a.row.name.length-b.row.name.length||
    (a.row.id<b.row.id?-1:a.row.id>b.row.id?1:0))
  const counts=new Map<string,number>()
  for(const item of ranked){
    const key=item.tier+'/'+item.row.source
    item.ordinal=counts.get(key)??0
    counts.set(key,item.ordinal+1)
  }
  return ranked.sort((a,b)=>a.tier-b.tier||a.ordinal-b.ordinal).map(item=>item.row)
}
