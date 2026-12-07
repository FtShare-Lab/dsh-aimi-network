import { createElement, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import css from './AampBody.module.css'

export type TagTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'
export type SettingsFormLabels = Record<string, string>

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'default'
  size?: 'sm' | 'md'
  icon?: ReactNode
}

export function Button({ variant = 'default', size = 'md', icon, className, children, ...props }: ButtonProps) {
  return <button {...props} className={[css.uiButton, variant === 'primary' ? css.uiButtonPrimary : '', size === 'sm' ? css.uiButtonSmall : '', className ?? ''].filter(Boolean).join(' ')}>{icon}{children}</button>
}

interface IconProps { size?: number }
function Icon({ size = 16, children }: IconProps & { children: string }) {
  return <span aria-hidden="true" style={{ display: 'inline-flex', width: size, height: size, alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>{children}</span>
}
export const IconCheckCircleOutlineRegular = (props: IconProps) => <Icon {...props}>✓</Icon>
export const IconChecklistOutlineRegular = (props: IconProps) => <Icon {...props}>☷</Icon>
export const IconClockOutlineRegular = (props: IconProps) => <Icon {...props}>◷</Icon>
export const IconPlusOutlineRegular = (props: IconProps) => <Icon {...props}>＋</Icon>
export const IconRefreshOutlineRegular = (props: IconProps) => <Icon {...props}>↻</Icon>
export const IconSendOutlineRegular = (props: IconProps) => <Icon {...props}>➤</Icon>

export function Tag({ tone = 'neutral', children }: { tone?: TagTone; children?: ReactNode }) {
  return <span className={`${css.uiTag} ${css[`uiTag_${tone}`]}`}>{children}</span>
}

export interface SettingsFieldState {
  text: string
  overridden?: boolean
  invalid?: boolean
  writable?: boolean
}

export interface SettingsFormShell {
  writable: boolean
  dirty: boolean
  saving: boolean
  failed: boolean
}

export interface SettingsFormActions {
  edit: (field: string, text: string) => void
  resetField: (field: string) => void
  save: () => Promise<void>
  discard: () => void
}

export interface SettingsFormScope<T> {
  getSnapshot: () => { value?: T }
  subscribe: (listener: () => void) => () => void
  save?: (value: T) => Promise<void> | void
  reset?: () => void
}

type FieldDefinition = { field: string; write?: (value: string) => Promise<boolean> | boolean }

export function settingsTextField(field: string): FieldDefinition { return { field } }
export function settingsNumberField(field: string): FieldDefinition { return { field } }

export class SettingsFormModel<T extends object> {
  private readonly values: T
  private readonly initial: T
  private readonly writes: Map<string, (value: string) => Promise<boolean> | boolean>
  private store?: SnapshotStore<unknown>
  private projection?: () => unknown
  private failed = false
  private saving = false

  constructor(private readonly scope: SettingsFormScope<T>, fields: FieldDefinition[], secretFields: FieldDefinition[] = []) {
    this.initial = { ...(scope.getSnapshot().value ?? {}) } as T
    this.values = { ...this.initial }
    this.writes = new Map([...fields, ...secretFields].filter(field => field.write !== undefined).map(field => [field.field, field.write as (value: string) => Promise<boolean> | boolean]))
  }

  field(field: string): SettingsFieldState {
    const value = (this.values as Record<string, unknown>)[field]
    return { text: value === undefined || value === null ? '' : String(value), writable: true }
  }

  shell(): SettingsFormShell {
    return { writable: true, dirty: JSON.stringify(this.values) !== JSON.stringify(this.initial), saving: this.saving, failed: this.failed }
  }

  actions(): SettingsFormActions {
    return {
      edit: (field, text) => { (this.values as Record<string, unknown>)[field] = text; this.publish() },
      resetField: field => { delete (this.values as Record<string, unknown>)[field]; this.publish() },
      save: () => this.save(),
      discard: () => {
        const values = this.values as Record<string, unknown>
        for (const key of Object.keys(values)) delete values[key]
        Object.assign(values, this.initial)
        this.publish()
      },
    }
  }

  bind<TState>(projection: () => TState): SnapshotStore<TState> {
    const store = createSnapshotStore(projection(), { flush: 'sync' })
    this.store = store as SnapshotStore<unknown>
    this.projection = projection
    return store
  }

  async save(): Promise<void> {
    this.saving = true
    this.failed = false
    try {
      for (const [field, write] of this.writes) {
        if (field in this.values) await write(String((this.values as Record<string, unknown>)[field] ?? ''))
      }
      await this.scope.save?.({ ...this.values })
    } catch (error) {
      this.failed = true
      throw error
    } finally {
      this.saving = false
      this.publish()
    }
  }

  dispose(): void {}

  private publish(): void {
    if (this.store === undefined) return
    // The controller supplies the projection through the store's initial state;
    // refresh is triggered by the host form subscription on the next render.
    this.store.set(this.projection?.() ?? this.store.getSnapshot())
  }
}

export function SettingsForm({ children, onSave, onDiscard, state }: { children?: ReactNode; onSave?: () => Promise<void>; onDiscard?: () => void; state?: SettingsFormShell }) {
  return <form className={css.settingsForm} onSubmit={event => { event.preventDefault(); void onSave?.() }} data-saving={state?.saving ? 'true' : 'false'}>{children}</form>
}

interface SettingsValueFieldProps extends SettingsFieldState {
  id: string
  label: string
  placeholder?: string
  numeric?: boolean
  disabled?: boolean
  overriddenLabel?: string
  resetLabel?: string
  invalidLabel?: string
  onEdit: (text: string) => void
  onReset?: () => void
}

export function SettingsValueField({ id, label, placeholder, numeric, disabled, text, onEdit }: SettingsValueFieldProps) {
  const inputProps: InputHTMLAttributes<HTMLInputElement> = { id, value: text, placeholder, disabled, type: numeric ? 'number' : 'text', onChange: event => { onEdit(event.currentTarget.value) } }
  return <label className={css.settingsField} htmlFor={id}><span>{label}</span><input {...inputProps} /></label>
}

export function SettingsSecretField({ id, label, disabled, text, onEdit, configured, stateLabel }: SettingsValueFieldProps & { configured?: boolean; stateLabel?: string }) {
  return <label className={css.settingsField} htmlFor={id}><span>{label}{configured && stateLabel ? ` · ${stateLabel}` : ''}</span><input id={id} type="password" value={text} disabled={disabled} onChange={event => { onEdit(event.currentTarget.value) }} /></label>
}
