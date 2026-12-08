interface ChromeBackgroundApi {
  runtime?: {
    onMessage?: {
      addListener(
        cb: (
          message: unknown,
          sender: unknown,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void;
    };
    openOptionsPage?: () => Promise<void> | void;
  };
}

const chromeApi = (globalThis as unknown as { chrome?: ChromeBackgroundApi }).chrome;

chromeApi?.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
  if (
    message &&
    typeof message === 'object' &&
    (message as { type?: string }).type === 'skilldeck:open-options'
  ) {
    void chromeApi.runtime?.openOptionsPage?.();
    sendResponse({ ok: true });
  }
});
