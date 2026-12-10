import type { ViewMountInfo } from './types';

export interface HostBridgeIdentity {
  pluginId: string;
  instanceId: string;
  contributionId: string;
  libraryId: string;
}

type PendingCommand = {
  resolve: (data: unknown) => void;
  reject: (err: Error) => void;
  timer: number;
};

function parseIdentityFromUrl(): HostBridgeIdentity {
  const url = new URL(window.location.href);
  const pluginId = url.hostname || 'com.dolag.serpentboard';
  const pathParts = url.pathname.replace(/^\/+/u, '').split('/');
  const instanceIdFromPath = pathParts[0] ? decodeURIComponent(pathParts[0]) : '';
  return {
    pluginId,
    instanceId: url.searchParams.get('instanceId') || instanceIdFromPath,
    contributionId: url.searchParams.get('contributionId') || '',
    libraryId: url.searchParams.get('libraryId') || '',
  };
}

class SerpentBoardHostBridge {
  readonly identity: HostBridgeIdentity;
  private pendingCommands = new Map<string, PendingCommand>();
  private lastThemeRevision = -1;
  private mountListeners = new Set<(info: ViewMountInfo) => void>();
  private stateListeners = new Set<(state: ViewMountInfo['state']) => void>();
  private themeListeners = new Set<(theme: 'light' | 'dark') => void>();
  private saveRequestHandler: (() => Promise<boolean>) | null = null;
  private mountedInfo: ViewMountInfo | null = null;
  private currentTheme: 'light' | 'dark' = 'dark';
  private initialized = false;

  constructor() {
    this.identity = parseIdentityFromUrl();
  }

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    window.addEventListener('message', (event) => {
      if (event.source !== window.parent) return;
      const msg = event.data as Record<string, unknown> | null;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      if (msg.type === 'plugin-ui.theme-changed') {
        const rev = typeof msg.revision === 'number' ? msg.revision : 0;
        if (rev <= this.lastThemeRevision) return;
        this.lastThemeRevision = rev;
        const theme = msg.theme === 'light' ? 'light' : 'dark';
        this.currentTheme = theme;
        document.documentElement.dataset.theme = theme;
        document.documentElement.style.colorScheme = theme;
        const tokens = msg.tokens as Record<string, string> | undefined;
        if (tokens) {
          for (const [key, val] of Object.entries(tokens)) {
            if (key.startsWith('--')) {
              document.documentElement.style.setProperty(key, val);
            }
          }
        }
        for (const fn of this.themeListeners) fn(theme);
        return;
      }

      if (msg.type === 'plugin-ui.view-mounted') {
        const info: ViewMountInfo = {
          viewType: (msg.viewType as ViewMountInfo['viewType']) || 'sidebar',
          libraryId: typeof msg.libraryId === 'string' ? msg.libraryId : this.identity.libraryId,
          state: msg.state as ViewMountInfo['state'],
        };
        this.mountedInfo = info;
        for (const fn of this.mountListeners) fn(info);
        return;
      }

      if (msg.type === 'plugin-ui.view-state-changed') {
        const state = msg.state as ViewMountInfo['state'];
        if (this.mountedInfo) {
          this.mountedInfo = { ...this.mountedInfo, state };
        }
        for (const fn of this.stateListeners) fn(state);
        return;
      }

      if (msg.type === 'plugin-ui.request-save') {
        const requestId = String(msg.requestId ?? '');
        const handler = this.saveRequestHandler;
        void (handler ? handler() : Promise.resolve(true))
          .then((ok) => {
            window.parent.postMessage(
              {
                type: 'plugin-ui.save-result',
                requestId,
                ok: Boolean(ok),
              },
              '*',
            );
          })
          .catch(() => {
            window.parent.postMessage(
              {
                type: 'plugin-ui.save-result',
                requestId,
                ok: false,
              },
              '*',
            );
          });
        return;
      }

      if (msg.type === 'plugin-ui.command-result') {
        const requestId = String(msg.requestId ?? '');
        const pending = this.pendingCommands.get(requestId);
        if (!pending) return;
        window.clearTimeout(pending.timer);
        this.pendingCommands.delete(requestId);
        if (msg.ok === true) {
          pending.resolve(msg.data);
        } else {
          pending.reject(new Error(String(msg.errorCode || 'command-failed')));
        }
      }
    });

    window.parent.postMessage(
      {
        type: 'plugin-ui.ready',
        contributionId: this.identity.contributionId,
        instanceId: this.identity.instanceId,
      },
      '*',
    );
  }

  onMounted(listener: (info: ViewMountInfo) => void): () => void {
    this.mountListeners.add(listener);
    if (this.mountedInfo) listener(this.mountedInfo);
    return () => this.mountListeners.delete(listener);
  }

  onStateChanged(listener: (state: ViewMountInfo['state']) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onThemeChanged(listener: (theme: 'light' | 'dark') => void): () => void {
    this.themeListeners.add(listener);
    listener(this.currentTheme);
    return () => this.themeListeners.delete(listener);
  }

  onSaveRequested(handler: () => Promise<boolean>): () => void {
    this.saveRequestHandler = handler;
    return () => {
      if (this.saveRequestHandler === handler) {
        this.saveRequestHandler = null;
      }
    };
  }

  notifyDirtyState(dirty: boolean, label?: string): void {
    window.parent.postMessage(
      {
        type: 'plugin-ui.dirty-state',
        dirty,
        ...(label ? { label } : {}),
      },
      '*',
    );
  }

  toggleHostSidePanels(): void {
    window.parent.postMessage(
      {
        type: 'plugin-ui.toggle-side-panels',
      },
      '*',
    );
  }

  openPluginSettings(): void {
    window.parent.postMessage(
      {
        type: 'plugin-ui.open-plugin-settings',
        pluginId: this.identity.pluginId,
      },
      '*',
    );
  }

  copyImageToClipboard(dataUrl: string): void {
    window.parent.postMessage(
      {
        type: 'plugin-ui.copy-image-clipboard',
        dataUrl,
      },
      '*',
    );
  }

  writeTextToClipboard(text: string): void {
    window.parent.postMessage(
      {
        type: 'plugin-ui.write-text-clipboard',
        text,
      },
      '*',
    );
  }

  invokeCommand<T = unknown>(commandId: string, input?: unknown, timeoutMs = 35_000): Promise<T> {
    const requestId = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pendingCommands.delete(requestId);
        reject(new Error(`RPC timeout for ${commandId}`));
      }, timeoutMs);

      this.pendingCommands.set(requestId, {
        resolve: (data) => resolve(data as T),
        reject,
        timer,
      });

      window.parent.postMessage(
        {
          type: 'plugin-ui.invoke-command',
          requestId,
          commandId,
          context: {},
          ...(input === undefined ? {} : { input }),
        },
        '*',
      );
    });
  }

  buildLibraryMediaUrl(kind: 'thumbnail' | 'preview' | 'source', assetId: string): string {
    const { pluginId, instanceId, contributionId, libraryId } = this.identity;
    const url = new URL(
      `serpent-plugin://${pluginId}/${encodeURIComponent(instanceId)}/__library-media__/${kind}/${encodeURIComponent(assetId)}`,
    );
    url.searchParams.set('libraryId', libraryId);
    url.searchParams.set('contributionId', contributionId);
    return url.toString();
  }
}

export const hostBridge = new SerpentBoardHostBridge();
