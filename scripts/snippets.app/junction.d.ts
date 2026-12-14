import type {
  IncomingSource,
  IntentDefinition,
  Junction,
  JunctionIdentity,
  ObservableValue,
} from "@priemskiyyy/junction";
import type { LinkingInput } from "@priemskiyyy/junction-react-native";
import type { Linking } from "react-native";

type OpenDocument = { workspaceId: string; documentId: string };

type OpenComment = { commentId: string; accountId?: string | undefined };

type ShowAnnouncement = { announcementId: string };

export declare const session: ObservableValue<JunctionIdentity>;

export declare const intents: {
  openDocument: IntentDefinition<OpenDocument, OpenDocument, false>;
  openComment: IntentDefinition<OpenComment, OpenComment, true>;
  showAnnouncement: IntentDefinition<ShowAnnouncement, ShowAnnouncement, false>;
};

export declare const junction: Junction<
  typeof intents,
  { links: IncomingSource<LinkingInput, typeof Linking> }
>;
