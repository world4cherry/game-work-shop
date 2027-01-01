// The release binds the complete catalogue separately. Changing the workbook
// container must not change an unchanged object's evidence. Keep every other
// field (including the upstream version, licence, recipe and output digest).
export function objectProof<T extends {intake:{workbook?:string}}>(row:T){
  const {workbook,...intake}=row.intake
  return {...row,intake} as T
}

// Preserve the project ID and proof of a previously downloadable object.
// The current catalogue advertises the installed ID for new layouts. An
// explicit old add command and old locks still use the exact original bytes.
type Promotion={code:string,model:{id:string,sha256:string,bytes:number},intake:{workbook:string}}
type Item={id:string,builtIn?:{id:string,sha256:string,bytes:number}|null}
export function projectIdentity<T extends Item>(row:T,records:Promotion[]){
  if(!row.builtIn)return row
  const prior=records.find(r=>r.code===row.id)
  if(!prior)return row
  const {model,intake}=prior
  if(model.id!==row.builtIn.id||model.sha256!==row.builtIn.sha256||model.bytes!==row.builtIn.bytes)
    throw Error('E_PROMOTION '+row.id)
  return {...row,status:'external-glb',builtIn:null,intake}
}
