export interface PendingToolRequest {
  id: string;
  toolName: string;
  args: Record<string, string>;
  reasoning?: string;
}

export class ApprovalState {
  private pending: PendingToolRequest | null = null;
  private resolver: ((approved: boolean) => void) | null = null;

  requestApproval(tool: PendingToolRequest): Promise<boolean> {
    return new Promise((resolve) => {
      this.pending = tool;
      this.resolver = resolve;
    });
  }

  pendingRequest(): PendingToolRequest | null {
    return this.pending;
  }

  respond(approved: boolean): void {
    if (this.resolver) {
      this.resolver(approved);
      this.resolver = null;
    }
    this.pending = null;
  }

  isPending(): boolean {
    return this.pending !== null;
  }
}

let _instance: ApprovalState | null = null;

export function getApprovalState(): ApprovalState {
  if (!_instance) _instance = new ApprovalState();
  return _instance;
}
