/** Structural types for optional dsh services that are not part of the public SDK. */
export interface SessionTitleService {
  rename(session: unknown, title: string): void
}

/** Construct a type-only brand without depending on a host-only helper. */
export function brandString<T extends string>(value: string): T {
  return value as T
}
