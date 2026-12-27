export const root: string, production: string, fixtures: string, sourceLevels: string, fixtureLevels: string, models: string, registry: string
export function levelDir(id: string, revision: number | string): string
export function combinedLevels(): string
export function regular(path: string): Buffer
export function sha(data: string | Buffer): string
export function readRoster(base?:string): {mode:string, suites:Record<string,string[]>, scope:{entries:{key:string,parent:string|null}[],defaultKey:string|null}, policy: Record<string,{random:boolean,negative:string[]}>, cases: Record<string,string[]>, desk:string[]}
export function requireProduction(base?:string): ReturnType<typeof readRoster>
export function inspectContent(repo?:string): {
  files: Map<string, Buffer>
  index: {schemaVersion: number, revisions: Array<{
    key: string, location: string, parent: string | null, desk: boolean, files: number, art: boolean, models: string[], digest: string
  }>, models: string[]}
}
