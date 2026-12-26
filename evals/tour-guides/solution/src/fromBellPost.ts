import type { BellPost, Message } from "src/bellPost";
import type { IncomingSource, SourceObservation } from "@priemskiyyy/junction";

type Press = { message: Message; pressId: string };

const observe = ({ message, pressId }: Press): SourceObservation<Message> => ({
  input: message,
  interaction: { key: pressId, scope: "installation" },
});

export const fromBellPost = (
  bellPost: BellPost,
): IncomingSource<Message, BellPost> => ({
  name: "bell-post",
  native: bellPost,
  resource: "bell-post",
  attach: (sink) => {
    const stop = bellPost.listen((event) => {
      if (event.type === "failed") {
        sink.fail(new Error(event.reason));
      } else if (event.type === "pressed") {
        sink.push(observe(event));
      }
    });

    return {
      initial: async () => {
        const press = await bellPost.startedBy();

        if (press === null) {
          return null;
        }

        return observe(press);
      },
      dispose: stop,
    };
  },
});
