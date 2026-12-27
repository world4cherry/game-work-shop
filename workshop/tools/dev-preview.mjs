// Development regression programs explicitly request both sources.
// The shared server used by previews and author kits keeps its own narrow root.
import {combinedLevels} from './project-paths.mjs'
import {preview as serve} from './serve.mjs'
export {browserReady} from './serve.mjs'

export const regressionLevels = combinedLevels()
export function preview(build,port,first,html,nav,levels) {
  return serve(build,port,first,html,nav,levels ?? process.env.LEVELS ?? regressionLevels)
}
