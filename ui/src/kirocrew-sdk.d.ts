declare module '@kirocrew/app-sdk' {
  export interface AppApi {
    post<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
  }

  export interface AppApiError extends Error {
    readonly status: number
    readonly body: string
  }

  export function useAppApi(): AppApi
  export function useLanguageGeneration(): number
}

declare module '@kirocrew/app-sdk/ui' {
  import type {
    ButtonHTMLAttributes,
    ComponentPropsWithoutRef,
    ComponentType,
    ForwardRefExoticComponent,
    InputHTMLAttributes,
    ReactNode,
    RefAttributes,
  } from 'react'

  type NoHtml<T> = Omit<T, 'dangerouslySetInnerHTML'>

  export const PageHeader: ComponentType<{ title: ReactNode; subtitle?: string; actions?: ReactNode }>
  export const Card: ComponentType<NoHtml<ComponentPropsWithoutRef<'div'>>>
  export const CardTitle: ComponentType<NoHtml<ComponentPropsWithoutRef<'h3'>>>
  export const Btn: ForwardRefExoticComponent<
    ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; busy?: boolean; danger?: boolean } & RefAttributes<HTMLButtonElement>
  >
  export const Input: ForwardRefExoticComponent<InputHTMLAttributes<HTMLInputElement> & RefAttributes<HTMLInputElement>>
  export const Badge: ComponentType<{
    variant: 'ok' | 'err' | 'warn' | 'aim' | 'muted'
    children: ReactNode
  } & Omit<ComponentPropsWithoutRef<'span'>, 'children' | 'dangerouslySetInnerHTML'>>
  export const ContentSkeleton: ComponentType<{ rows?: number; className?: string }>
  export const EmptyState: ComponentType<{
    icon: ReactNode
    title: string
    subtitle?: string
    action?: ReactNode
    testId?: string
  }>
  export const ErrorNotice: ComponentType<{
    message?: string | null
    title?: string
    variant?: 'block' | 'inline'
    className?: string
    askAgent?: boolean
  }>
}
