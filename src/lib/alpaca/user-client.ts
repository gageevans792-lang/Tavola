import Alpaca from '@alpacahq/alpaca-trade-api';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createUserAlpacaClient(apiKey: string, secretKey: string, baseUrl: string): any {
  return new Alpaca({
    keyId:     apiKey,
    secretKey: secretKey,
    baseUrl:   baseUrl,
    paper:     !baseUrl.includes('live'),
  }) as any;
}

export function userAlpacaHeaders(apiKey: string, secretKey: string): Record<string, string> {
  return {
    'APCA-API-KEY-ID':     apiKey,
    'APCA-API-SECRET-KEY': secretKey,
    'Content-Type':        'application/json',
  };
}
