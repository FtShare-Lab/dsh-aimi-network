import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { createElement } from 'react'
import type { PropsLocale, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
type SidebarRightTabDefinition = any
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { AampBody, type AampBodyProps } from './AampBody.tsx'
import { AampTitle } from './AampTitle.ts'
import { en, NS, zh } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { amiAamp: import('./locales.ts').AmiAampKey }
}

const ID = '@rockyft/dsh-aamp-ui'
const KIND = 'ami-aamp'

function definition(t: TranslateNS<'amiAamp'>): SidebarRightTabDefinition {
  return { id: ID, kind: KIND, title: () => t('type.label'), guide: [{ id: 'aamp', order: 20, title: () => t('guide.title'), description: () => t('guide.description') }], keepMounted: true }
}

export const inject = ['slots', 'locale', 'sidebarRightTabs', 'uiWorkspace']

export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  const uiWorkspace = ctx.get('uiWorkspace') as { openSession(sessionId: string): void }
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ami-aamp-ui: dictionaries')
  ctx.effect(() => ctx.sidebarRightTabs.register(definition(t)), 'ami-aamp-ui: tab type')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID, locale: NS }, (props: AampBodyProps) => createElement(AampBody, { ...props, openSession: sessionId => { uiWorkspace.openSession(sessionId) } }))), 'ami-aamp-ui: body')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: ID, locale: NS }, AampTitle)), 'ami-aamp-ui: title')
}

export type { PropsLocale }
