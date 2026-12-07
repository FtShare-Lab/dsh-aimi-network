declare module '@deepseek-ai/dsh-client-connection' {
  export interface HostConnectionHandle {
    requestRejection(request: unknown): number | undefined
  }
}

declare module '@deepseek-ai/dsh-host-webserver' {}
