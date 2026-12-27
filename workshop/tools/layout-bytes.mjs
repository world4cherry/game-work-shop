// The registered layout is immutable. Keep source number tokens (e.g. -0.0)
// when inserting the validated asset table. Never use this parser for validation.
export function composeLayoutBytes(text, assets, position) {
  const recipe = JSON.parse(text, (_, value, context) =>
    typeof value === 'number' ? JSON.rawJSON(context.source) : value)
  const fields = Object.entries(recipe)
  if (Object.hasOwn(recipe,'assets')) throw Error('E_LAYOUT unexpected assets in layout')
  fields.splice(position ?? fields.length, 0, ['assets', assets])
  return Buffer.from(JSON.stringify(Object.fromEntries(fields), null, 2) + '\n')
}
