import type { IntentDefinition, Junction } from "@priemskiyyy/junction";
import type { MockSource } from "@priemskiyyy/junction/mock";

type OpenDocument = { documentId: string };

export declare const links: MockSource<{ url: string }, null>;

export declare const testJunction: Junction<
  { openDocument: IntentDefinition<OpenDocument, OpenDocument, false> },
  { links: MockSource<{ url: string }, null>["source"] }
>;
