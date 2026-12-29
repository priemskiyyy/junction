import { createFakeChime } from "src/chime/createFakeChime.fixture";
import { notifications } from "src/chime/notifications";
import { testIncomingSource } from "src/testing/testIncomingSource";

testIncomingSource({
  name: "chime",
  createFixture: () => {
    const fake = createFakeChime();

    return {
      source: notifications({ chime: fake.chime }),
      native: fake.chime,
      open: () => {
        fake.press();
      },
      listeners: fake.consumers,
    };
  },
});
