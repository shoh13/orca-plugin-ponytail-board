// Minimal Node built-in declarations for the worker and Node tests (no node_modules required).
declare namespace NodeJS {
  interface ErrnoException extends Error {
    code?: string
  }
}

declare const process: {
  readonly env: Record<string, string | undefined>
  readonly platform: string
}

declare module 'node:fs' {
  export interface Dirent {
    readonly name: string
    isFile(): boolean
  }
  export interface FSWatcher {
    on(event: 'error', listener: (err: Error) => void): this
    close(): void
    unref?: () => void
  }
  export function existsSync(path: string): boolean
  export function mkdtempSync(prefix: string): string
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void
  export function writeFileSync(path: string, data: string, encoding: 'utf8'): void
  export function watch(
    filename: string,
    listener: (eventType: string, filename: string | null) => void
  ): FSWatcher
  export const promises: {
    readdir(path: string, options: { withFileTypes: true }): Promise<Dirent[]>
    readFile(path: string, encoding: 'utf8'): Promise<string>
  }
  const fsDefault: {
    existsSync: typeof existsSync
    mkdtempSync: typeof mkdtempSync
    rmSync: typeof rmSync
    writeFileSync: typeof writeFileSync
    watch: typeof watch
    promises: typeof promises
  }
  export default fsDefault
}

declare module 'node:os' {
  export function homedir(): string
  export function tmpdir(): string
  const osDefault: {
    homedir: typeof homedir
    tmpdir: typeof tmpdir
  }
  export default osDefault
}

declare module 'node:path' {
  export function join(...paths: string[]): string
  export function resolve(...paths: string[]): string
  export function dirname(p: string): string
  export function basename(p: string): string
  const pathDefault: {
    join: typeof join
    resolve: typeof resolve
    dirname: typeof dirname
    basename: typeof basename
  }
  export default pathDefault
}
