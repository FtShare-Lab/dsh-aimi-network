export function dshGeneration(versionText: unknown): '2' | '3' | 'unknown'
export function detectDshHost(): {
  version?: string
  generation: '2' | '3' | 'unknown'
  adapter: 'native-peer' | 'legacy-request' | 'capability-detected'
  profile?: string
  home?: string
}
