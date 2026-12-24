export interface Target {
  /** Ends in /v1. */
  baseUrl: string;
  /** The provider's own name for the model. */
  model: string;
  apiKey?: string;
}

export function sendChat(target: Target, body: string, signal: AbortSignal): Promise<Response> {
  return fetch(`${target.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(target.apiKey && { authorization: `Bearer ${target.apiKey}` }),
    },
    body,
    /* @info - following a redirect could send the prompt to a server the user never chose */
    redirect: "manual",
    signal,
  });
}
