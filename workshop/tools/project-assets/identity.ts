// The release binds the complete catalogue separately. Changing the workbook
// container must not change an unchanged object's evidence. Keep every other
// field (including the upstream version, licence, recipe and output digest).
export function objectProof<T extends {intake:{workbook?:string}}>(row:T){
  const {workbook,...intake}=row.intake
  return {...row,intake} as T
}
