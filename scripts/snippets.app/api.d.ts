export declare const api: {
  checkAccess: (request: {
    documentId: string;
    account: string;
    signal: AbortSignal;
  }) => Promise<{ allowed: boolean }>;
  fetchDocument: (request: {
    documentId: string;
    signal: AbortSignal;
  }) => Promise<{ status: "found" | "missing" | "unavailable" }>;
};
